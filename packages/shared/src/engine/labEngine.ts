import { GUN_RELICS, ORDINARY_ACCESSORIES, getGunRelicDef } from '../data/accessories.js';
import { COLLECTIBLE_CARDS, getCardDef } from '../data/cards.js';
import { SeededRng } from '../rng.js';
import {
  ALL_TAGS,
  GAME_VERSION,
  MAX_LOSSES,
  MAX_ORDINARY_ACCESSORIES,
  TARGET_WINS,
  getMaxHpForDay,
  type BattleResult,
  type BuildSnapshot,
  type BulletInstance,
  type BulletTag,
  type CardDef,
  type ForgeOffer,
  type GunRelicId,
  type LabState,
  type Rarity,
  type RunState,
  type StarLevel,
} from '../types.js';

function nextUid(run: RunState, prefix: string): string {
  run.uidCounter += 1;
  return `${prefix}_${run.uidCounter}`;
}

function advanceRng(run: RunState): SeededRng {
  const rng = new SeededRng(run.rngSeed);
  return rng;
}

function commitRng(run: RunState, rng: SeededRng): void {
  run.rngSeed = rng.getState();
}

export function getExecutionWheelOrder(run: Pick<RunState, 'wheels' | 'gunRelic'>): number[] {
  if (run.gunRelic === 'gun_zero') {
    return [1, 2].filter((idx) => run.wheels[idx]?.unlocked);
  }
  const base = [0, 1, 2];
  const def = getGunRelicDef(run.gunRelic);
  if (def && def.insertSlot !== null && run.wheels[3]?.unlocked) {
    const order = [...base];
    order.splice(Math.max(0, Math.min(order.length, def.insertSlot)), 0, 3);
    return order;
  }
  return base.filter((idx) => run.wheels[idx]?.unlocked);
}

/**
 * 界面展示的 4 弹匣从左到右顺序：
 * - 零之枪封印弹匣1时，弹匣1保持在最左侧（[0, 1, 2, 3]），不右移；
 * - 壹/贰/叁/肆之枪按插入槽位排序；
 * - 未解锁新弹匣时为 [0, 1, 2, 3]。
 */
export function getDisplayWheelOrder(run: Pick<RunState, 'wheels' | 'gunRelic'>): number[] {
  if (run.gunRelic === 'gun_zero') {
    return [0, 1, 2, 3];
  }
  const unlocked = getExecutionWheelOrder(run);
  const locked = [0, 1, 2, 3].filter((i) => !unlocked.includes(i));
  return [...unlocked, ...locked];
}

export function getLastExecutionWheelIndex(run: Pick<RunState, 'wheels' | 'gunRelic'>): number {
  const order = getExecutionWheelOrder(run);
  return order.length > 0 ? order[order.length - 1] : 2;
}

export function getRarityWeightsForDay(day: number): Record<Exclude<Rarity, 'basic'>, number> {
  if (day <= 2) return { white: 80, blue: 20, gold: 0 };
  if (day <= 5) return { white: 55, blue: 38, gold: 7 };
  if (day <= 8) return { white: 35, blue: 45, gold: 20 };
  return { white: 20, blue: 45, gold: 35 };
}

export function computeCardInspirationWeight(
  card: CardDef,
  day: number,
  selectedTags: readonly BulletTag[],
  onlyRare = false,
): number {
  if (!card.collectible || card.rarity === 'basic') return 0;
  if (onlyRare && card.rarity === 'white') return 0;
  const rarityWeights = getRarityWeightsForDay(day);
  const base = rarityWeights[card.rarity];
  if (base <= 0) return 0;
  if (selectedTags.length === 0) return base;

  let hits = 0;
  for (const tag of selectedTags) {
    if (card.tags.includes(tag)) hits += 1;
  }
  const mult = hits === 0 ? 0.3 : hits === 1 ? 2.5 : hits === 2 ? 6.5 : 14.0;
  return base * mult;
}

export function sampleInspirationPool(rng: SeededRng, hasOilBottle: boolean): BulletTag[] {
  const count = hasOilBottle ? 8 : 6;
  return rng.shuffle(ALL_TAGS).slice(0, Math.min(count, ALL_TAGS.length));
}

function createFreshLab(rng: SeededRng, hasOilBottle: boolean): LabState {
  return {
    mode: 'choose',
    mailBullets: [],
    forgeOffers: [],
    inspirationPool: sampleInspirationPool(rng, hasOilBottle),
    selectedTags: [],
    pendingOrdinaryAccessory: null,
  };
}

export function createNewRun(playerId: string, nickname: string, seed: number): RunState {
  const rng = new SeededRng(seed);
  const run: RunState = {
    runId: `run_${Math.abs(seed).toString(36)}_${Date.now().toString(36)}`,
    playerId,
    nickname: nickname.trim() || '漫游枪手',
    day: 1,
    wins: 0,
    losses: 0,
    status: 'in_lab',
    globalSeed: (seed >>> 0) || 0x9e3779b9,
    rngSeed: rng.getState(),
    wheels: [
      { index: 0, unlocked: true, bullets: [] },
      { index: 1, unlocked: true, bullets: [] },
      { index: 2, unlocked: true, bullets: [] },
      { index: 3, unlocked: false, bullets: [] },
    ],
    accessories: [],
    gunRelic: null,
    activeInspirationTags: [],
    pendingPostBattleRewards: {
      extraMailBullets: 0,
      guaranteedRareMail: false,
      forgeDiscount: 0,
    },
    lab: createFreshLab(rng, false),
    history: [],
    uidCounter: 0,
  };

  const pushInit = (wheelIdx: number, cardId: string) => {
    run.wheels[wheelIdx].bullets.push({
      uid: nextUid(run, 'b'),
      cardId,
      star: 1,
    });
  };

  // 初始弹匣配置：弹匣1（1攻3防）/ 弹匣2（2攻2防）/ 弹匣3（3攻1防），总是先攻击再防御
  pushInit(0, 'attack');
  pushInit(0, 'defend');
  pushInit(0, 'defend');
  pushInit(0, 'defend');

  pushInit(1, 'attack');
  pushInit(1, 'attack');
  pushInit(1, 'defend');
  pushInit(1, 'defend');

  pushInit(2, 'attack');
  pushInit(2, 'attack');
  pushInit(2, 'attack');
  pushInit(2, 'defend');

  commitRng(run, rng);
  return run;
}

export interface MergeableGroup {
  cardId: string;
  star: StarLevel;
  count: number;
}

/**
 * 查询某单个弹匣中可手动三合一融合的子弹组（不跨弹匣，不自动融合）。
 */
export function getMergeableGroupsInWheel(
  run: Pick<RunState, 'wheels'>,
  wheelIndex: number,
): MergeableGroup[] {
  const wheel = run.wheels[wheelIndex];
  if (!wheel) return [];
  const counts = new Map<string, MergeableGroup>();
  for (const b of wheel.bullets) {
    if (b.star >= 3) continue;
    const key = `${b.cardId}::${b.star}`;
    const existing = counts.get(key);
    if (existing) {
      existing.count += 1;
    } else {
      counts.set(key, { cardId: b.cardId, star: b.star, count: 1 });
    }
  }
  return Array.from(counts.values()).filter((g) => g.count >= 3);
}

/**
 * 手动在指定弹匣内执行一次三合一升星（将3枚同名同星子弹原地合成为高一星级）。
 */
export function manualMergeInWheel(
  run: RunState,
  wheelIndex: number,
  targetCardId?: string,
  targetStar?: StarLevel,
): { ok: boolean; error?: string; merged?: { cardId: string; newStar: StarLevel } } {
  if (run.status !== 'in_lab') return { ok: false, error: '当前不在研发室' };
  const wheel = run.wheels[wheelIndex];
  if (!wheel) return { ok: false, error: '无效弹匣' };

  const groups = getMergeableGroupsInWheel(run, wheelIndex);
  const chosen =
    targetCardId !== undefined && targetStar !== undefined
      ? groups.find((g) => g.cardId === targetCardId && g.star === targetStar)
      : groups[0];

  if (!chosen) return { ok: false, error: '该弹匣内没有满足3枚同名同星的子弹可融合' };

  const indices: number[] = [];
  for (let i = 0; i < wheel.bullets.length && indices.length < 3; i++) {
    const b = wheel.bullets[i];
    if (b.cardId === chosen.cardId && b.star === chosen.star) {
      indices.push(i);
    }
  }
  if (indices.length < 3) return { ok: false, error: '融合数量不足' };

  const firstIdx = indices[0];
  const removeSet = new Set(indices);
  const remaining = wheel.bullets.filter((_, idx) => !removeSet.has(idx));
  const newStar = (chosen.star + 1) as StarLevel;
  const newBullet: BulletInstance = {
    uid: nextUid(run, 'b'),
    cardId: chosen.cardId,
    star: newStar,
  };
  remaining.splice(firstIdx, 0, newBullet);
  wheel.bullets = remaining;

  return { ok: true, merged: { cardId: chosen.cardId, newStar } };
}

/**
 * 从单局全局随机种子派生下一场战斗的确定性种子。
 */
export function deriveNextBattleSeed(run: RunState): number {
  const rng = advanceRng(run);
  const battleSeed = rng.int(1, 2147483640);
  commitRng(run, rng);
  return battleSeed;
}

export function canPlaceCardInWheel(
  run: RunState,
  cardId: string,
  targetWheelIndex: number,
): { ok: boolean; reason?: string } {
  const wheel = run.wheels[targetWheelIndex];
  if (!wheel) return { ok: false, reason: '无效弹匣' };
  const def = getCardDef(cardId);
  if (!def) return { ok: false, reason: '未知子弹' };

  // 放入锁定弹匣（临时仓库）不受位置约束
  if (!wheel.unlocked) {
    return { ok: true };
  }

  if (def.lastUnlockedWheelOnly) {
    const lastIdx = getLastExecutionWheelIndex(run);
    if (targetWheelIndex !== lastIdx) {
      return { ok: false, reason: '精确射击只能放入最后一个活跃弹匣（或先暂存至锁定弹匣）' };
    }
  }
  return { ok: true };
}

export function openMailbox(run: RunState): { ok: boolean; error?: string } {
  if (run.status !== 'in_lab') return { ok: false, error: '当前不在研发室' };
  if (run.lab.mode !== 'choose') return { ok: false, error: '本回合已选定模式' };

  const rng = advanceRng(run);
  let count = 6;
  if (run.accessories.includes('precision_mold')) count += 1;
  if (run.gunRelic === 'gun_three') count -= 1;
  count += run.pendingPostBattleRewards.extraMailBullets;
  count = Math.max(1, count);

  const guaranteeRare = run.pendingPostBattleRewards.guaranteedRareMail;
  run.pendingPostBattleRewards.extraMailBullets = 0;
  run.pendingPostBattleRewards.guaranteedRareMail = false;

  const pickedCards: CardDef[] = [];
  for (let i = 0; i < count; i++) {
    const forceRare = i === 0 && guaranteeRare;
    const weighted = COLLECTIBLE_CARDS.map((card) => ({
      item: card,
      weight: computeCardInspirationWeight(card, run.day, run.activeInspirationTags, forceRare),
    })).filter((e) => e.weight > 0);
    const chosen = rng.weightedPick(weighted) ?? COLLECTIBLE_CARDS[0];
    pickedCards.push(chosen);
  }

  run.lab.mode = 'mailbox';
  run.lab.mailBullets = pickedCards.map((c) => ({
    offerId: nextUid(run, 'mail'),
    cardId: c.id,
    taken: false,
  }));

  commitRng(run, rng);
  return { ok: true };
}

export function takeMailBullet(
  run: RunState,
  offerId: string,
  targetWheelIndex: number,
  targetIndex?: number,
): { ok: boolean; error?: string } {
  if (run.status !== 'in_lab' || run.lab.mode !== 'mailbox') {
    return { ok: false, error: '当前未打开邮筒' };
  }
  const offer = run.lab.mailBullets.find((m) => m.offerId === offerId);
  if (!offer || offer.taken) return { ok: false, error: '该子弹已领取或不存在' };

  const check = canPlaceCardInWheel(run, offer.cardId, targetWheelIndex);
  if (!check.ok) return { ok: false, error: check.reason };

  offer.taken = true;
  const targetBullets = run.wheels[targetWheelIndex].bullets;
  const newBullet: BulletInstance = {
    uid: nextUid(run, 'b'),
    cardId: offer.cardId,
    star: 1,
  };
  if (typeof targetIndex === 'number' && Number.isInteger(targetIndex)) {
    const insertAt = Math.max(0, Math.min(targetBullets.length, targetIndex));
    targetBullets.splice(insertAt, 0, newBullet);
  } else {
    targetBullets.push(newBullet);
  }
  return { ok: true };
}

export function enterForge(run: RunState): { ok: boolean; error?: string } {
  if (run.status !== 'in_lab') return { ok: false, error: '当前不在研发室' };
  if (run.day <= 1) return { ok: false, error: '首场战斗后开放锻造' };
  if (run.lab.mode !== 'choose') return { ok: false, error: '本回合已选定模式' };

  const rng = advanceRng(run);
  const offers: ForgeOffer[] = [];
  const showGunRelicFirst = run.day >= 4 && run.gunRelic === null;

  if (showGunRelicFirst) {
    const relic = rng.pick(GUN_RELICS)!;
    offers.push({
      offerId: nextUid(run, 'forge'),
      kind: 'gun_relic',
      itemId: relic.id,
      baseBurnCost: 7,
      claimed: false,
    });
  }

  const ordinaryNeeded = 4 - offers.length;
  const availableOrdinary = ORDINARY_ACCESSORIES.filter((a) => !run.accessories.includes(a.id));
  const pool = availableOrdinary.length >= ordinaryNeeded ? availableOrdinary : ORDINARY_ACCESSORIES;
  const chosenOrdinary = rng.shuffle(pool).slice(0, ordinaryNeeded);

  for (const acc of chosenOrdinary) {
    offers.push({
      offerId: nextUid(run, 'forge'),
      kind: 'ordinary',
      itemId: acc.id,
      baseBurnCost: 3,
      claimed: false,
    });
  }

  run.lab.mode = 'forge';
  run.lab.forgeOffers = offers;
  commitRng(run, rng);
  return { ok: true };
}

export function getEffectiveBurnCost(run: RunState, offer: ForgeOffer): number {
  return Math.max(1, offer.baseBurnCost - run.pendingPostBattleRewards.forgeDiscount);
}

export function forgeOffer(
  run: RunState,
  offerId: string,
  bulletUids: string[],
): { ok: boolean; error?: string; needsReplaceChoice?: boolean } {
  if (run.status !== 'in_lab' || run.lab.mode !== 'forge') {
    return { ok: false, error: '当前未进入锻造模式' };
  }
  if (run.lab.pendingOrdinaryAccessory) {
    return { ok: false, error: '请先处理刚锻造出的饰品' };
  }
  const offer = run.lab.forgeOffers.find((o) => o.offerId === offerId);
  if (!offer || offer.claimed) return { ok: false, error: '该锻造项不可用' };

  const required = getEffectiveBurnCost(run, offer);
  const uniqueUids = Array.from(new Set(bulletUids));
  if (uniqueUids.length !== required) {
    return { ok: false, error: `必须恰好选择并销毁 ${required} 枚子弹` };
  }

  // 验证所有 uid 均存在于弹匣中（允许彻底拆空任意弹匣）
  const uidSet = new Set(uniqueUids);
  let found = 0;
  for (const w of run.wheels) {
    for (const b of w.bullets) {
      if (uidSet.has(b.uid)) found += 1;
    }
  }
  if (found !== required) {
    return { ok: false, error: '部分选中子弹不存在' };
  }

  // 执行销毁
  for (const w of run.wheels) {
    w.bullets = w.bullets.filter((b) => !uidSet.has(b.uid));
  }

  offer.claimed = true;
  if (run.pendingPostBattleRewards.forgeDiscount > 0) {
    run.pendingPostBattleRewards.forgeDiscount = 0;
  }

  if (offer.kind === 'gun_relic') {
    const relicId = offer.itemId as GunRelicId;
    run.gunRelic = relicId;
    if (relicId === 'gun_zero') {
      run.wheels[0].unlocked = false;
      run.wheels[1].unlocked = true;
      run.wheels[2].unlocked = true;
      run.wheels[3].unlocked = false;
    } else {
      // 解锁第四弹匣后不再有锁定仓库
      run.wheels[0].unlocked = true;
      run.wheels[1].unlocked = true;
      run.wheels[2].unlocked = true;
      run.wheels[3].unlocked = true;
    }
    return { ok: true, needsReplaceChoice: false };
  }

  // 普通饰品：有空槽直接放入空位；无空槽则进入顶替或丢弃选择
  if (run.accessories.length < MAX_ORDINARY_ACCESSORIES) {
    run.accessories.push(offer.itemId);
    return { ok: true, needsReplaceChoice: false };
  }

  run.lab.pendingOrdinaryAccessory = offer.itemId;
  return { ok: true, needsReplaceChoice: true };
}

export function resolvePendingAccessory(
  run: RunState,
  action: { type: 'discard' } | { type: 'replace'; slotIndex: number },
): { ok: boolean; error?: string } {
  const pending = run.lab.pendingOrdinaryAccessory;
  if (!pending) return { ok: false, error: '没有待处理的饰品' };

  if (action.type === 'discard') {
    run.lab.pendingOrdinaryAccessory = null;
    return { ok: true };
  }

  if (action.slotIndex < 0 || action.slotIndex >= run.accessories.length) {
    return { ok: false, error: '无效饰品槽位' };
  }
  run.accessories[action.slotIndex] = pending;
  run.lab.pendingOrdinaryAccessory = null;
  return { ok: true };
}

export function moveBullet(
  run: RunState,
  bulletUid: string,
  targetWheelIndex: number,
  targetIndex?: number,
): { ok: boolean; error?: string } {
  if (run.status !== 'in_lab') return { ok: false, error: '当前不在研发室' };
  let sourceWheelIdx = -1;
  let bulletIdx = -1;
  for (let wi = 0; wi < run.wheels.length; wi++) {
    const idx = run.wheels[wi].bullets.findIndex((b) => b.uid === bulletUid);
    if (idx >= 0) {
      sourceWheelIdx = wi;
      bulletIdx = idx;
      break;
    }
  }
  if (sourceWheelIdx < 0) return { ok: false, error: '未找到该子弹' };

  const bullet = run.wheels[sourceWheelIdx].bullets[bulletIdx];

  if (sourceWheelIdx === targetWheelIndex) {
    if (typeof targetIndex !== 'number' || !Number.isInteger(targetIndex)) {
      return { ok: true };
    }
    const list = run.wheels[sourceWheelIdx].bullets;
    const rawTarget = Math.max(0, Math.min(list.length, targetIndex));
    const insertAt = bulletIdx < rawTarget ? rawTarget - 1 : rawTarget;
    if (insertAt === bulletIdx) return { ok: true };
    list.splice(bulletIdx, 1);
    list.splice(Math.max(0, Math.min(list.length, insertAt)), 0, bullet);
    return { ok: true };
  }

  const check = canPlaceCardInWheel(run, bullet.cardId, targetWheelIndex);
  if (!check.ok) return { ok: false, error: check.reason };

  run.wheels[sourceWheelIdx].bullets.splice(bulletIdx, 1);
  const targetBullets = run.wheels[targetWheelIndex].bullets;
  if (typeof targetIndex === 'number' && Number.isInteger(targetIndex)) {
    const insertAt = Math.max(0, Math.min(targetBullets.length, targetIndex));
    targetBullets.splice(insertAt, 0, bullet);
  } else {
    targetBullets.push(bullet);
  }
  return { ok: true };
}

export function toggleInspirationTag(run: RunState, tag: BulletTag): { ok: boolean } {
  if (run.status !== 'in_lab') return { ok: false };
  if (!run.lab.inspirationPool.includes(tag)) return { ok: false };
  const idx = run.lab.selectedTags.indexOf(tag);
  if (idx >= 0) {
    run.lab.selectedTags.splice(idx, 1);
  } else {
    run.lab.selectedTags.push(tag);
  }
  return { ok: true };
}

export function buildSnapshotFromRun(run: RunState): BuildSnapshot {
  return {
    version: GAME_VERSION,
    playerId: run.playerId,
    nickname: run.nickname,
    day: run.day,
    wins: run.wins,
    losses: run.losses,
    maxHp: getMaxHpForDay(run.day),
    wheels: run.wheels.map((w) => ({
      unlocked: w.unlocked,
      bullets: w.bullets.map((b) => ({ cardId: b.cardId, star: b.star })),
    })),
    accessories: [...run.accessories],
    gunRelic: run.gunRelic,
  };
}

export function applyBattleResultToRun(
  run: RunState,
  opponentSnapshot: BuildSnapshot,
  result: BattleResult,
): void {
  if (result.winner === 'player') {
    run.wins += 1;
  } else {
    run.losses += 1;
  }

  run.history.push({
    day: run.day,
    opponentName: opponentSnapshot.nickname,
    opponentIsBot: Boolean(opponentSnapshot.isBot),
    winner: result.winner,
    isDraw: result.isDraw,
    rounds: result.rounds,
  });

  if (run.wins >= TARGET_WINS) {
    run.status = 'victory';
    return;
  }
  if (run.losses >= MAX_LOSSES) {
    run.status = 'defeat';
    return;
  }

  // 进入下一天，锁定上回合选好的灵感标签用于下回合邮筒
  run.activeInspirationTags = [...run.lab.selectedTags];
  run.pendingPostBattleRewards = {
    extraMailBullets:
      run.pendingPostBattleRewards.extraMailBullets + result.postBattleRewards.extraMailBullets,
    guaranteedRareMail:
      run.pendingPostBattleRewards.guaranteedRareMail || result.postBattleRewards.guaranteedRareMail,
    forgeDiscount:
      run.pendingPostBattleRewards.forgeDiscount + result.postBattleRewards.forgeDiscount,
  };

  run.day += 1;
  const rng = advanceRng(run);
  run.lab = createFreshLab(rng, run.accessories.includes('oil_bottle'));
  commitRng(run, rng);
}
