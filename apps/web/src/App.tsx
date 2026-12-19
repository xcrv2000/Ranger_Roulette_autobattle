import { useEffect, useRef, useState } from 'react';
import {
  applyBattleResultToRun,
  applyGameTextsPatch,
  buildSnapshotFromRun,
  createNewRun,
  deriveNextBattleSeed,
  getAccessoryDef,
  getGunRelicDef,
  hashStringToSeed,
  pickBotSnapshot,
  simulateBattle,
  type BuildSnapshot,
  type CardDef,
  type GunRelicId,
  type PartialGameTextsBundle,
  type RunState,
  type StarLevel,
} from '@rr/shared';
import {
  getOrCreatePlayerId,
  hasSavedNickname,
  hasSeenTutorial,
  loadActiveRun,
  loadSavedNickname,
  loadUserSettings,
  markTutorialSeen,
  requestMatchOrFallback,
  saveActiveRun,
  saveNickname,
  saveUserSettings,
  submitRunFinish,
  trackTelemetryEvent,
  type BattleSpeedPref,
  type ClientMatchResult,
} from './utils/storage';
import { preloadGameAssets } from './utils/preloadAssets';
import { sfx } from './utils/sound';
import { UI_TEXT, applyUiTextPatch, type UiTextSchema } from './utils/uiText';
import { AccessoryIcon } from './components/AccessoryIcon';
import { CardInspectModal } from './components/CardBadge';
import { TitleScreen } from './components/TitleScreen';
import { LabView } from './components/LabView';
import { BattleView } from './components/BattleView';
import { EndScreen } from './components/EndScreen';
import { CodexModal } from './components/CodexModal';
import { LeaderboardModal } from './components/LeaderboardModal';
import { TutorialModal } from './components/TutorialModal';
import { DevAnnotatorDock } from './components/DevAnnotatorDock';

type Screen = 'title' | 'lab' | 'battle' | 'end';

const HIDE_DEV_TOOLS =
  (import.meta as unknown as { env?: Record<string, string> }).env?.VITE_HIDE_DEV_TOOLS === 'true';

function describeDomTarget(el: HTMLElement, root: HTMLElement): string {
  const annotated = el.closest('[data-annotate]') as HTMLElement | null;
  if (annotated && root.contains(annotated)) {
    const label = annotated.getAttribute('data-annotate');
    if (label) return label;
  }
  const text = (el.innerText || el.getAttribute('title') || el.getAttribute('alt') || '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 26);
  const tag = el.tagName.toLowerCase();
  if (text) return `${tag}「${text}」`;
  return tag;
}

function createDay4SandboxRun(playerId: string, nickname: string): RunState {
  const seed = hashStringToSeed(`sandbox-d4:${playerId}`);
  const r = createNewRun(playerId, nickname, seed);
  r.day = 4;
  r.wins = 3;
  r.losses = 1;
  r.accessories = ['bayonet', 'heavy_barrel'];
  r.wheels[0].bullets = [
    { uid: 'sb_1', cardId: 'gunslinger_02', star: 1 },
    { uid: 'sb_2', cardId: 'gunslinger_02', star: 1 },
    { uid: 'sb_3', cardId: 'gunslinger_02', star: 1 },
    { uid: 'sb_4', cardId: 'gunslinger_33', star: 1 },
    { uid: 'sb_5', cardId: 'pvp_01', star: 1 },
  ];
  r.wheels[1].bullets = [
    { uid: 'sb_6', cardId: 'gunslinger_20', star: 1 },
    { uid: 'sb_7', cardId: 'gunslinger_17', star: 1 },
    { uid: 'sb_8', cardId: 'gunslinger_30', star: 1 },
  ];
  r.wheels[2].bullets = [
    { uid: 'sb_9', cardId: 'gunslinger_04', star: 1 },
    { uid: 'sb_10', cardId: 'ext_06', star: 1 },
    { uid: 'sb_11', cardId: 'gunslinger_23', star: 1 },
  ];
  r.wheels[3].bullets = [
    { uid: 'sb_12', cardId: 'attack', star: 1 },
    { uid: 'sb_13', cardId: 'defend', star: 1 },
  ];
  return r;
}

export function App() {
  const [playerId] = useState(() => getOrCreatePlayerId());
  const [needInitialName, setNeedInitialName] = useState(() => !hasSavedNickname());
  const [nickname, setNickname] = useState(() => loadSavedNickname());
  const [run, setRun] = useState<RunState | null>(() => loadActiveRun());
  const [screen, setScreen] = useState<Screen>('title');
  const [matching, setMatching] = useState(false);
  const [activeMatch, setActiveMatch] = useState<{
    playerSnapshot: BuildSnapshot;
    match: ClientMatchResult;
  } | null>(null);
  const [showCodex, setShowCodex] = useState(false);
  const [showLeaderboard, setShowLeaderboard] = useState(false);
  const [showTutorial, setShowTutorial] = useState(false);
  const [settings, setSettings] = useState(() => {
    const loaded = loadUserSettings();
    sfx.enabled = loaded.soundOn;
    return loaded;
  });
  const soundOn = settings.soundOn;

  // 全局通用子弹/饰品/新弹匣详情弹窗（覆盖全游戏所有位置长按与点击）
  const [inspectCard, setInspectCard] = useState<{ card: CardDef; star: StarLevel } | null>(null);
  const [inspectAccessoryId, setInspectAccessoryId] = useState<string | null>(null);
  const [inspectGunRelicId, setInspectGunRelicId] = useState<GunRelicId | null>(null);

  // 实时文案版本号（编辑文案后触发全局刷新）
  const [textRevision, setTextRevision] = useState(0);

  // 实机批注与文案迭代工作台状态
  const [dockOpen, setDockOpen] = useState(() => !HIDE_DEV_TOOLS);
  const [mobileDockOpen, setMobileDockOpen] = useState(false);
  const [pickMode, setPickMode] = useState(false);
  const [pickedTarget, setPickedTarget] = useState<{ screen: string; targetLabel: string } | null>(
    null,
  );
  const [focusCardId, setFocusCardId] = useState<string | null>(null);
  const [hoverBox, setHoverBox] = useState<{
    top: number;
    left: number;
    width: number;
    height: number;
    label: string;
  } | null>(null);

  const phoneContainerRef = useRef<HTMLDivElement | null>(null);

  // 启动时静默预加载全部压缩图集与立绘，大幅加速移动端/公网图片呈现
  useEffect(() => {
    preloadGameAssets();
  }, []);

  // 启动时从服务端拉取已保存的文案覆盖，实现刷新/跨端一致
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch('/api/dev/texts');
        if (!res.ok) return;
        const data = (await res.json()) as {
          uiText?: Partial<Record<keyof UiTextSchema, Record<string, string>>> | null;
          gameTexts?: PartialGameTextsBundle | null;
        };
        if (cancelled) return;
        let changed = false;
        if (data.uiText) {
          applyUiTextPatch(data.uiText);
          changed = true;
        }
        if (data.gameTexts) {
          applyGameTextsPatch(data.gameTexts);
          changed = true;
        }
        if (changed) {
          setTextRevision((v) => v + 1);
        }
      } catch {
        // 离线或无后端时保持内置默认文案
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const currentScreenLabel = (() => {
    if (inspectCard) return `子弹详情(${inspectCard.card.name})`;
    if (showCodex) return '图鉴';
    if (showLeaderboard) return '排行榜';
    if (screen === 'title') return '首页';
    if (screen === 'lab') return '研发室';
    if (screen === 'battle') return '战斗舞台';
    return '终局结算';
  })();

  // 实机点选批注模式：在手机视口内高亮任意元素并捕获点击
  useEffect(() => {
    if (!pickMode) {
      setHoverBox(null);
      return;
    }
    const root = phoneContainerRef.current;
    if (!root) return;

    const handleMove = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (!target || !root.contains(target)) {
        setHoverBox(null);
        return;
      }
      const annotated = (target.closest('[data-annotate]') as HTMLElement | null) || target;
      const boxEl = root.contains(annotated) ? annotated : target;
      const rootRect = root.getBoundingClientRect();
      const rect = boxEl.getBoundingClientRect();
      setHoverBox({
        top: rect.top - rootRect.top,
        left: rect.left - rootRect.left,
        width: rect.width,
        height: rect.height,
        label: describeDomTarget(target, root),
      });
    };

    const handleClickCapture = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (!target || !root.contains(target)) return;
      e.preventDefault();
      e.stopPropagation();
      const label = describeDomTarget(target, root);
      setPickedTarget({ screen: currentScreenLabel, targetLabel: label });
      setPickMode(false);
      setHoverBox(null);
      if (window.innerWidth < 1024) {
        setMobileDockOpen(true);
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setPickMode(false);
        setHoverBox(null);
      }
    };

    root.addEventListener('mousemove', handleMove, true);
    root.addEventListener('click', handleClickCapture, true);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      root.removeEventListener('mousemove', handleMove, true);
      root.removeEventListener('click', handleClickCapture, true);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [pickMode, currentScreenLabel]);

  const updateRun = (next: RunState | null) => {
    setRun(next);
    saveActiveRun(next);
  };

  const handleSaveNickname = (nameInput: string) => {
    const saved = saveNickname(nameInput);
    setNickname(saved);
    setNeedInitialName(false);
    if (run) {
      const next = structuredClone(run);
      next.nickname = saved;
      updateRun(next);
    }
  };

  const handleStartNewRun = () => {
    const globalSeed = hashStringToSeed(`${playerId}:${Date.now()}:${performance.now()}`);
    const fresh = createNewRun(playerId, nickname, globalSeed);
    updateRun(fresh);
    setScreen('lab');
    trackTelemetryEvent({ playerId, eventType: 'run_start', day: 1, wins: 0 });
    if (!hasSeenTutorial()) {
      markTutorialSeen();
      setShowTutorial(true);
    }
  };

  const handleResumeRun = () => {
    if (!run) return;
    setScreen(run.status === 'in_lab' ? 'lab' : 'end');
  };

  const handleStartBattle = async () => {
    if (!run || matching) return;
    setMatching(true);
    try {
      const nextRun = structuredClone(run);
      if (nextRun.lab.selectedTags.length > 0) {
        trackTelemetryEvent({
          playerId: nextRun.playerId,
          eventType: 'inspiration_pick',
          day: nextRun.day,
          wins: nextRun.wins,
          payload: { tags: nextRun.lab.selectedTags },
        });
      }
      const battleSeed = deriveNextBattleSeed(nextRun);
      updateRun(nextRun);

      const playerSnapshot = buildSnapshotFromRun(nextRun);
      const match = await requestMatchOrFallback(playerSnapshot, battleSeed);
      setActiveMatch({ playerSnapshot, match });
      setScreen('battle');
    } finally {
      setMatching(false);
    }
  };

  const handleFinishBattle = () => {
    if (!run || !activeMatch) return;
    const nextRun = structuredClone(run);
    applyBattleResultToRun(
      nextRun,
      activeMatch.match.opponentSnapshot,
      activeMatch.match.battleResult,
    );
    updateRun(nextRun);
    setActiveMatch(null);

    if (nextRun.status === 'victory' || nextRun.status === 'defeat') {
      void submitRunFinish(buildSnapshotFromRun(nextRun), nextRun.wins, nextRun.losses);
      setScreen('end');
    } else {
      setScreen('lab');
    }
  };

  const handleToggleSound = () => {
    setSettings((prev) => {
      const next = { ...prev, soundOn: !prev.soundOn };
      sfx.enabled = next.soundOn;
      saveUserSettings(next);
      return next;
    });
  };

  const handleChangeDefaultSpeed = (speed: BattleSpeedPref) => {
    setSettings((prev) => {
      const next = { ...prev, defaultBattleSpeed: speed };
      saveUserSettings(next);
      return next;
    });
  };

  const handleQuickJump = (target: 'title' | 'lab_d4' | 'battle_demo' | 'end_demo') => {
    setShowCodex(false);
    setShowLeaderboard(false);
    setInspectCard(null);
    setInspectAccessoryId(null);
    setInspectGunRelicId(null);

    if (target === 'title') {
      setScreen('title');
      return;
    }
    if (target === 'lab_d4') {
      const demo = createDay4SandboxRun(playerId, nickname);
      updateRun(demo);
      setScreen('lab');
      return;
    }
    if (target === 'battle_demo') {
      const base = run && run.status === 'in_lab' ? structuredClone(run) : createDay4SandboxRun(playerId, nickname);
      const seed = deriveNextBattleSeed(base);
      updateRun(base);
      const playerSnapshot = buildSnapshotFromRun(base);
      const opponentSnapshot = pickBotSnapshot(base.day, base.wins, seed);
      const battleResult = simulateBattle(playerSnapshot, opponentSnapshot, seed);
      setActiveMatch({
        playerSnapshot,
        match: {
          matchId: `demo_${seed}`,
          opponentSnapshot,
          battleResult,
          matchedFrom: 'bot_pool',
          offlineFallback: true,
        },
      });
      setScreen('battle');
      return;
    }
    if (target === 'end_demo') {
      const demo = createDay4SandboxRun(playerId, nickname);
      demo.wins = 12;
      demo.losses = 2;
      demo.day = 14;
      demo.status = 'victory';
      updateRun(demo);
      setScreen('end');
    }
  };

  const handleEditCardFromModal = (card: CardDef) => {
    setInspectCard(null);
    setFocusCardId(card.id);
    if (window.innerWidth < 1024) {
      setMobileDockOpen(true);
    } else {
      setDockOpen(true);
    }
  };

  return (
    <div
      className="h-[100dvh] w-full bg-[#0a0807] flex items-stretch justify-center overflow-hidden"
      data-text-rev={textRevision}
    >
      {/* 左侧/居中：真实 430px 手机竖屏游戏画面 */}
      <div className="flex-1 h-[100dvh] flex justify-center items-center relative overflow-hidden">
        <div
          ref={phoneContainerRef}
          className={`w-full max-w-[430px] h-[100dvh] bg-[#151210] shadow-[0_0_50px_rgba(0,0,0,0.92)] border-x border-[#3d322a] relative overflow-hidden ${
            pickMode ? 'cursor-crosshair' : ''
          }`}
        >
          {screen === 'title' && (
            <TitleScreen
              nickname={nickname}
              needInitialNameModal={needInitialName}
              savedRun={run}
              soundOn={soundOn}
              defaultBattleSpeed={settings.defaultBattleSpeed}
              onSaveNickname={handleSaveNickname}
              onStartNewRun={handleStartNewRun}
              onResumeRun={handleResumeRun}
              onOpenCodex={() => setShowCodex(true)}
              onOpenLeaderboard={() => setShowLeaderboard(true)}
              onOpenTutorial={() => setShowTutorial(true)}
              onToggleSound={handleToggleSound}
              onChangeDefaultSpeed={handleChangeDefaultSpeed}
              onClearSavedRun={() => updateRun(null)}
            />
          )}

          {screen === 'lab' && run && (
            <LabView
              run={run}
              matching={matching}
              soundOn={soundOn}
              onUpdateRun={(next) => updateRun(next)}
              onStartBattle={handleStartBattle}
              onToggleSound={handleToggleSound}
              onOpenCodex={() => setShowCodex(true)}
              onOpenTutorial={() => setShowTutorial(true)}
              onBackToTitle={() => setScreen('title')}
              onInspectCard={(card, star) => setInspectCard({ card, star })}
              onInspectAccessory={(id) => setInspectAccessoryId(id)}
              onInspectGunRelic={(id) => setInspectGunRelicId(id)}
            />
          )}

          {screen === 'battle' && run && activeMatch && (
            <BattleView
              currentWins={run.wins}
              currentLosses={run.losses}
              initialSpeedMode={settings.defaultBattleSpeed}
              playerSnapshot={activeMatch.playerSnapshot}
              opponentSnapshot={activeMatch.match.opponentSnapshot}
              battleResult={activeMatch.match.battleResult}
              onFinishBattle={handleFinishBattle}
              onInspectCard={(card, star) => setInspectCard({ card, star })}
              onInspectAccessory={(id) => setInspectAccessoryId(id)}
            />
          )}

          {screen === 'end' && run && (
            <EndScreen
              run={run}
              onStartNewRun={handleStartNewRun}
              onBackToTitle={() => setScreen('title')}
              onOpenLeaderboard={() => setShowLeaderboard(true)}
              onInspectCard={(card, star) => setInspectCard({ card, star })}
              onInspectAccessory={(id) => setInspectAccessoryId(id)}
              onInspectGunRelic={(id) => setInspectGunRelicId(id)}
            />
          )}

          {showCodex && <CodexModal onClose={() => setShowCodex(false)} />}
          {showLeaderboard && <LeaderboardModal onClose={() => setShowLeaderboard(false)} />}
          {showTutorial && (
            <TutorialModal
              onClose={() => {
                markTutorialSeen();
                setShowTutorial(false);
              }}
            />
          )}

          {/* 全局通用长按子弹详情弹窗 */}
          <CardInspectModal
            card={inspectCard?.card ?? null}
            star={inspectCard?.star ?? 1}
            onClose={() => setInspectCard(null)}
            onEditCardText={!HIDE_DEV_TOOLS ? handleEditCardFromModal : undefined}
          />

          {/* 全局通用饰品详情弹窗 */}
          {inspectAccessoryId &&
            (() => {
              const acc = getAccessoryDef(inspectAccessoryId);
              if (!acc) return null;
              return (
                <div
                  className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4"
                  onClick={() => setInspectAccessoryId(null)}
                  data-annotate="通用弹窗 · 饰品详情"
                >
                  <div
                    className="w-full max-w-[330px] bg-[#1a1512] border-2 border-[#f59e0b]/85 cw-reticle p-4 space-y-2.5 shadow-2xl"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <div className="flex items-center gap-2.5">
                      <AccessoryIcon accessoryId={acc.id} sizeClass="w-11 h-11" />
                      <div className="min-w-0 flex-1">
                        <div className="text-base font-black text-[#fcd34d]">{acc.name}</div>
                        <div className="text-[11px] text-[#a69787]">{acc.archetype}</div>
                      </div>
                    </div>
                    <p className="text-sm text-[#f2e8da] leading-relaxed m-0 bg-[#120f0d] p-3 border border-[#3d322a]">
                      {acc.description}
                    </p>
                    <button
                      type="button"
                      onClick={() => setInspectAccessoryId(null)}
                      className="w-full py-2 cw-chamfer-sm bg-[#27201c] border border-[#5b4a3e] text-[#f2e8da] text-xs font-bold cursor-pointer"
                    >
                      {UI_TEXT.common.close}
                    </button>
                  </div>
                </div>
              );
            })()}

          {/* 全局通用新弹匣详情弹窗（长按锻造炉新弹匣卡片展开完整说明） */}
          {inspectGunRelicId &&
            (() => {
              const gun = getGunRelicDef(inspectGunRelicId);
              if (!gun) return null;
              return (
                <div
                  className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4"
                  onClick={() => setInspectGunRelicId(null)}
                  data-annotate="通用弹窗 · 新弹匣详情"
                >
                  <div
                    className="w-full max-w-[330px] bg-[#1a1512] border-2 cw-reticle p-4 space-y-2.5 shadow-2xl"
                    style={{ borderColor: gun.colorHex }}
                    onClick={(e) => e.stopPropagation()}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="text-base font-black text-[#f2e8da]">{gun.name}</div>
                      <span
                        className="text-xs font-mono px-2 py-0.5 cw-chamfer-xs font-black"
                        style={{
                          backgroundColor: gun.colorHex,
                          color: gun.id === 'gun_two' ? '#0f172a' : '#ffffff',
                        }}
                      >
                        7
                      </span>
                    </div>
                    <p className="text-sm text-[#f2e8da] leading-relaxed m-0 bg-[#120f0d] p-3 border border-[#3d322a]">
                      {gun.description}
                    </p>
                    <button
                      type="button"
                      onClick={() => setInspectGunRelicId(null)}
                      className="w-full py-2 cw-chamfer-sm bg-[#27201c] border border-[#5b4a3e] text-[#f2e8da] text-xs font-bold cursor-pointer"
                    >
                      {UI_TEXT.common.close}
                    </button>
                  </div>
                </div>
              );
            })()}

          {/* 点选批注模式高亮浮框 */}
          {pickMode && hoverBox && (
            <div
              className="pointer-events-none absolute z-[80] border-2 border-amber-400 bg-amber-400/15 rounded transition-all duration-75"
              style={{
                top: hoverBox.top,
                left: hoverBox.left,
                width: hoverBox.width,
                height: hoverBox.height,
              }}
            >
              <span className="absolute -top-5 left-0 px-1.5 py-0.5 rounded bg-amber-400 text-stone-950 text-[10px] font-black whitespace-nowrap shadow">
                {hoverBox.label}
              </span>
            </div>
          )}
        </div>

        {/* 桌面收起后的呼出小按钮 */}
        {!HIDE_DEV_TOOLS && !dockOpen && (
          <button
            type="button"
            onClick={() => setDockOpen(true)}
            className="hidden lg:flex fixed right-3 top-3 z-40 items-center gap-1 px-3 py-1.5 rounded-full bg-amber-500 text-stone-950 text-xs font-black shadow-lg"
          >
            📝 批注 / 改文案
          </button>
        )}

        {/* 手机/窄屏浮动呼出按钮 */}
        {!HIDE_DEV_TOOLS && !mobileDockOpen && (
          <button
            type="button"
            onClick={() => setMobileDockOpen(true)}
            className="lg:hidden fixed right-2 bottom-2 z-40 px-2.5 py-1.5 rounded-full bg-amber-500/90 text-stone-950 text-[11px] font-black shadow-lg border border-amber-200/70"
          >
            📝 批注
          </button>
        )}
      </div>

      {/* 桌面端右侧常驻实机迭代工作台 */}
      {!HIDE_DEV_TOOLS && dockOpen && (
        <div className="hidden lg:flex h-[100dvh] shrink-0 relative">
          <button
            type="button"
            onClick={() => setDockOpen(false)}
            title="收起批注面板"
            className="absolute -left-6 top-1/2 -translate-y-1/2 z-30 w-6 h-14 rounded-l-lg bg-stone-900 border border-r-0 border-stone-700 text-stone-300 text-xs flex items-center justify-center hover:bg-stone-800"
          >
            ›
          </button>
          <DevAnnotatorDock
            currentScreenLabel={currentScreenLabel}
            phoneContainerRef={phoneContainerRef}
            pickMode={pickMode}
            onTogglePickMode={setPickMode}
            pickedTarget={pickedTarget}
            onClearPickedTarget={() => setPickedTarget(null)}
            focusCardId={focusCardId}
            onClearFocusCardId={() => setFocusCardId(null)}
            onTextsUpdated={() => setTextRevision((v) => v + 1)}
            onQuickJump={handleQuickJump}
          />
        </div>
      )}

      {/* 手机/窄屏抽屉版实机迭代工作台 */}
      {!HIDE_DEV_TOOLS && mobileDockOpen && (
        <div className="lg:hidden fixed inset-0 z-50 bg-black/70 flex justify-end">
          <div className="w-full max-w-[390px] h-full">
            <DevAnnotatorDock
              currentScreenLabel={currentScreenLabel}
              phoneContainerRef={phoneContainerRef}
              pickMode={pickMode}
              onTogglePickMode={(next) => {
                setPickMode(next);
                if (next) setMobileDockOpen(false);
              }}
              pickedTarget={pickedTarget}
              onClearPickedTarget={() => setPickedTarget(null)}
              focusCardId={focusCardId}
              onClearFocusCardId={() => setFocusCardId(null)}
              onTextsUpdated={() => setTextRevision((v) => v + 1)}
              onQuickJump={(t) => {
                handleQuickJump(t);
                setMobileDockOpen(false);
              }}
              onCloseMobile={() => setMobileDockOpen(false)}
            />
          </div>
        </div>
      )}
    </div>
  );
}
