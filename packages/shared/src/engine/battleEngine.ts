import { getAccessoryDef, getGunRelicDef } from '../data/accessories.js';
import { getCardDef } from '../data/cards.js';
import { SeededRng } from '../rng.js';
import {
  FATIGUE_START_ROUND,
  MAX_RECURSION_DEPTH,
  scaleStarValue,
  type ActorSide,
  type ActorSnapshotView,
  type BattleEvent,
  type BattleResult,
  type BattleRollSlotView,
  type BuildSnapshot,
  type GunRelicId,
  type PostBattleRewards,
  type StarLevel,
  type StatusId,
} from '../types.js';

interface RuntimeBullet {
  cardId: string;
  star: StarLevel;
  consumed: boolean;
  temporary?: boolean;
}

interface RuntimeWheel {
  wheelIndex: number;
  unlocked: boolean;
  bullets: RuntimeBullet[];
  reloadedByInfinite: boolean;
}

interface ScheduledAction {
  type: 'damage' | 'block';
  amount: number;
  label: string;
}

interface RuntimeActor {
  side: ActorSide;
  name: string;
  hp: number;
  maxHp: number;
  block: number;
  cell: 1 | 2 | 3;
  hatLost: boolean;
  wheels: RuntimeWheel[];
  /** 按出手顺序排列的活跃 wheelIndex 列表 */
  executionOrder: number[];
  accessories: Set<string>;
  gunRelic: GunRelicId | null;
  statuses: Record<StatusId, number>;
  fatigueTicks: number;
  scheduledNextRound: ScheduledAction[];
  /** 本回合临时追踪 */
  attacksPlayedThisRound: number;
  forwardMovedThisRound: number;
  bulletsFiredThisRound: Array<{ cardId: string; star: StarLevel; wheelIndex: number }>;
  moveBlockedThisRound: boolean;
  blockBrokenThisRound: boolean;
  misfireFrenzyTriggersThisRound: number;
  damageDealt: number;
  /** 本场限1次的【补射】局外奖励标记 */
  bountyTriggered: boolean;
  expTriggered: boolean;
  reflectDiscountTriggered: boolean;
}

function emptyStatuses(): Record<StatusId, number> {
  return {
    strength: 0,
    temp_strength: 0,
    sluggish: 0,
    halve_next_attack: 0,
    next_attack_double: 0,
    next_hit_zero: 0,
    reflect_next_hit: 0,
    intercept_move: 0,
    death_dance: 0,
    despair_dance: 0,
    heroic_charge: 0,
    suppression_lock: 0,
    infinite_roulette: 0,
  };
}

function toView(a: RuntimeActor): ActorSnapshotView {
  const activeStatuses: Partial<Record<StatusId, number>> = {};
  for (const [k, v] of Object.entries(a.statuses)) {
    if (v > 0) activeStatuses[k as StatusId] = v;
  }
  return {
    hp: a.hp,
    maxHp: a.maxHp,
    block: a.block,
    cell: a.cell,
    hatLost: a.hatLost,
    statuses: activeStatuses,
  };
}

function buildExecutionOrder(wheels: RuntimeWheel[], gunRelic: GunRelicId | null): number[] {
  if (gunRelic === 'gun_zero') {
    // 封印第1弹匣(0)，活跃为 1, 2
    return [1, 2].filter((idx) => wheels[idx]?.unlocked);
  }
  const base = [0, 1, 2];
  const relicDef = getGunRelicDef(gunRelic);
  if (relicDef && relicDef.insertSlot !== null && wheels[3]?.unlocked) {
    const order = [...base];
    const insertAt = Math.max(0, Math.min(order.length, relicDef.insertSlot));
    order.splice(insertAt, 0, 3);
    return order;
  }
  return base.filter((idx) => wheels[idx]?.unlocked);
}

function createActor(side: ActorSide, snap: BuildSnapshot): RuntimeActor {
  const accessories = new Set(snap.accessories);
  const gunRelic = snap.gunRelic ?? null;

  const wheels: RuntimeWheel[] = [0, 1, 2, 3].map((wi) => {
    const src = snap.wheels[wi];
    let unlocked = src ? src.unlocked : wi < 3;
    if (gunRelic === 'gun_zero') {
      unlocked = wi === 1 || wi === 2;
    } else if (gunRelic !== null) {
      unlocked = true;
    }
    return {
      wheelIndex: wi,
      unlocked,
      bullets: (src?.bullets ?? []).map((b) => ({
        cardId: b.cardId,
        star: b.star,
        consumed: false,
      })),
      reloadedByInfinite: false,
    };
  });

  const baseMaxHp = Math.max(1, snap.maxHp);
  const croissantBonus = accessories.has('croissant') ? 6 : 0;
  const maxHp = baseMaxHp + croissantBonus;

  const actor: RuntimeActor = {
    side,
    name: snap.nickname || (side === 'player' ? '漫游枪手' : '神秘对手'),
    hp: maxHp,
    maxHp,
    block: 0,
    cell: 2,
    hatLost: false,
    wheels,
    executionOrder: buildExecutionOrder(wheels, gunRelic),
    accessories,
    gunRelic,
    statuses: emptyStatuses(),
    fatigueTicks: 0,
    scheduledNextRound: [],
    attacksPlayedThisRound: 0,
    forwardMovedThisRound: 0,
    bulletsFiredThisRound: [],
    moveBlockedThisRound: false,
    blockBrokenThisRound: false,
    misfireFrenzyTriggersThisRound: 0,
    damageDealt: 0,
    bountyTriggered: false,
    expTriggered: false,
    reflectDiscountTriggered: false,
  };

  if (accessories.has('black_powder_can')) {
    actor.statuses.strength += 3;
  }

  return actor;
}

export function getDistance(a: { cell: 1 | 2 | 3 }, b: { cell: 1 | 2 | 3 }): number {
  return 4 - a.cell + (4 - b.cell) - 1;
}

export function simulateBattle(
  playerSnap: BuildSnapshot,
  opponentSnap: BuildSnapshot,
  seed: number,
): BattleResult {
  const rng = new SeededRng(seed);
  const player = createActor('player', playerSnap);
  const opponent = createActor('opponent', opponentSnap);
  const events: BattleEvent[] = [];
  const postBattleRewards: PostBattleRewards = {
    extraMailBullets: 0,
    guaranteedRareMail: false,
    forgeDiscount: 0,
  };

  let currentRound = 0;
  let ended = false;
  let winner: ActorSide = 'player';
  let isDraw = false;
  let drawReason: 'both_dead' | 'both_empty' | undefined;

  const getEnemy = (a: RuntimeActor): RuntimeActor => (a.side === 'player' ? opponent : player);

  const countAvailableBullets = (a: RuntimeActor): number => {
    let total = 0;
    for (const wi of a.executionOrder) {
      const w = a.wheels[wi];
      if (!w || !w.unlocked) continue;
      for (const b of w.bullets) {
        if (!b.consumed) total++;
      }
    }
    return total;
  };

  const countConsumedBullets = (a: RuntimeActor): number => {
    let total = 0;
    for (const wi of a.executionOrder) {
      const w = a.wheels[wi];
      if (!w || !w.unlocked) continue;
      for (const b of w.bullets) {
        if (b.consumed) total++;
      }
    }
    return total;
  };

  const checkDeaths = (): boolean => {
    if (ended) return true;
    const pDead = player.hp <= 0;
    const oDead = opponent.hp <= 0;
    if (!pDead && !oDead) return false;
    ended = true;
    if (pDead && oDead) {
      // 平局视作真实玩家胜利
      winner = 'player';
      isDraw = true;
      drawReason = 'both_dead';
    } else if (oDead) {
      winner = 'player';
      isDraw = false;
    } else {
      winner = 'opponent';
      isDraw = false;
    }
    events.push({
      type: 'battle_end',
      round: currentRound,
      winner,
      isDraw,
      drawReason,
      player: toView(player),
      opponent: toView(opponent),
    });
    return true;
  };

  const checkBothEmptyDraw = (): boolean => {
    if (ended) return true;
    if (
      countAvailableBullets(player) === 0 &&
      countAvailableBullets(opponent) === 0 &&
      player.scheduledNextRound.length === 0 &&
      opponent.scheduledNextRound.length === 0 &&
      player.hp > 0 &&
      opponent.hp > 0
    ) {
      ended = true;
      winner = 'player';
      isDraw = true;
      drawReason = 'both_empty';
      events.push({
        type: 'battle_end',
        round: currentRound,
        winner: 'player',
        isDraw: true,
        drawReason: 'both_empty',
        player: toView(player),
        opponent: toView(opponent),
      });
      return true;
    }
    return false;
  };

  const addStatus = (target: RuntimeActor, status: StatusId, delta: number) => {
    if (delta === 0) return;
    target.statuses[status] = Math.max(0, target.statuses[status] + delta);
    events.push({
      type: 'status',
      round: currentRound,
      target: target.side,
      status,
      delta,
      total: target.statuses[status],
      player: toView(player),
      opponent: toView(opponent),
    });
  };

  const gainBlock = (actor: RuntimeActor, rawAmount: number, label: string, mult = 1) => {
    const amount = Math.max(0, Math.round(rawAmount * mult));
    if (amount <= 0) return 0;
    actor.block += amount;
    events.push({
      type: 'block',
      round: currentRound,
      side: actor.side,
      amount,
      label,
      player: toView(player),
      opponent: toView(opponent),
    });
    return amount;
  };

  const healActor = (actor: RuntimeActor, amount: number, label: string) => {
    if (amount <= 0 || actor.hp <= 0) return;
    const actual = Math.min(actor.maxHp - actor.hp, amount);
    if (actual <= 0) return;
    actor.hp += actual;
    events.push({
      type: 'heal',
      round: currentRound,
      side: actor.side,
      amount: actual,
      label,
      player: toView(player),
      opponent: toView(opponent),
    });
  };

  const dealDamage = (
    attacker: RuntimeActor,
    baseAmount: number,
    label: string,
    opts?: {
      isAttack?: boolean;
      pierceHalf?: boolean;
      doubleBlockDamage?: boolean;
      damageMult?: number;
      noReflect?: boolean;
    },
  ): { hpLoss: number; unblocked: boolean; brokeBlock: boolean } => {
    if (ended) return { hpLoss: 0, unblocked: false, brokeBlock: false };
    const defender = getEnemy(attacker);
    const isAttack = opts?.isAttack ?? true;
    let dmg = baseAmount;

    if (isAttack) {
      dmg += attacker.statuses.strength + attacker.statuses.temp_strength;
    }
    if (opts?.damageMult && opts.damageMult !== 1) {
      dmg = Math.round(dmg * opts.damageMult);
    }
    if (isAttack && attacker.statuses.halve_next_attack > 0) {
      attacker.statuses.halve_next_attack -= 1;
      dmg = Math.floor(dmg / 2);
      events.push({
        type: 'status',
        round: currentRound,
        target: attacker.side,
        status: 'halve_next_attack',
        delta: -1,
        total: attacker.statuses.halve_next_attack,
        player: toView(player),
        opponent: toView(opponent),
      });
    }

    dmg = Math.max(0, dmg);

    if (isAttack && dmg > 0 && defender.statuses.next_hit_zero > 0) {
      defender.statuses.next_hit_zero -= 1;
      events.push({
        type: 'status',
        round: currentRound,
        target: defender.side,
        status: 'next_hit_zero',
        delta: -1,
        total: defender.statuses.next_hit_zero,
        player: toView(player),
        opponent: toView(opponent),
      });
      events.push({
        type: 'damage',
        round: currentRound,
        source: attacker.side,
        target: defender.side,
        rawAmount: dmg,
        blockedAmount: 0,
        hpLoss: 0,
        preventedByFakeTarget: true,
        label,
        player: toView(player),
        opponent: toView(opponent),
      });
      return { hpLoss: 0, unblocked: false, brokeBlock: false };
    }

    if (isAttack && dmg > 0 && defender.accessories.has('croc_jacket')) {
      dmg = Math.max(1, dmg - 2);
    }

    const blockBefore = defender.block;
    let blockedAmount = 0;
    let hpLoss = 0;

    if (dmg > 0) {
      if (opts?.pierceHalf) {
        const effectiveBlock = Math.floor(defender.block / 2);
        blockedAmount = Math.min(effectiveBlock, dmg);
        defender.block = Math.max(0, defender.block - blockedAmount);
        hpLoss = Math.max(0, dmg - blockedAmount);
      } else if (opts?.doubleBlockDamage) {
        // 对格挡造成双倍破坏：每1点伤害打掉2点格挡
        const blockAbsorb = Math.min(defender.block, dmg * 2);
        const dmgUsedOnBlock = Math.ceil(blockAbsorb / 2);
        defender.block = Math.max(0, defender.block - blockAbsorb);
        blockedAmount = blockAbsorb;
        hpLoss = Math.max(0, dmg - dmgUsedOnBlock);
      } else {
        blockedAmount = Math.min(defender.block, dmg);
        defender.block = Math.max(0, defender.block - blockedAmount);
        hpLoss = Math.max(0, dmg - blockedAmount);
      }
    }

    const brokeBlock = blockBefore > 0 && defender.block === 0;
    if (brokeBlock) {
      defender.blockBrokenThisRound = true;
    }

    defender.hp = Math.max(0, defender.hp - hpLoss);
    attacker.damageDealt += hpLoss;

    events.push({
      type: 'damage',
      round: currentRound,
      source: attacker.side,
      target: defender.side,
      rawAmount: dmg,
      blockedAmount,
      hpLoss,
      pierceHalf: opts?.pierceHalf,
      label,
      player: toView(player),
      opponent: toView(opponent),
    });

    if (hpLoss > 0 && !opts?.noReflect && defender.statuses.reflect_next_hit > 0) {
      const reflectAmt = defender.statuses.reflect_next_hit;
      defender.statuses.reflect_next_hit = 0;
      events.push({
        type: 'status',
        round: currentRound,
        target: defender.side,
        status: 'reflect_next_hit',
        delta: -reflectAmt,
        total: 0,
        player: toView(player),
        opponent: toView(opponent),
      });
      dealDamage(defender, reflectAmt, '自卫反射', { isAttack: false, noReflect: true });
    }

    return { hpLoss, unblocked: hpLoss > 0, brokeBlock };
  };

  const applySelfDamage = (
    actor: RuntimeActor,
    amount: number,
    label: string,
    wheelIndex: number,
    depth: number,
  ) => {
    if (ended || amount <= 0) return;
    actor.hp = Math.max(0, actor.hp - amount);
    events.push({
      type: 'self_damage',
      round: currentRound,
      side: actor.side,
      amount,
      label,
      player: toView(player),
      opponent: toView(opponent),
    });
    if (checkDeaths()) return;

    // 饰品：走火入魔（己方回合内因自身效果掉血时，随机打出本弹匣1枚未消耗子弹，每回合限2次）
    if (
      wheelIndex >= 0 &&
      actor.accessories.has('misfire_frenzy') &&
      actor.misfireFrenzyTriggersThisRound < 2 &&
      depth < MAX_RECURSION_DEPTH
    ) {
      const w = actor.wheels[wheelIndex];
      const avail = w?.bullets
        .map((b, idx) => ({ b, idx }))
        .filter((x) => !x.b.consumed && x.b.cardId !== 'dud');
      if (avail && avail.length > 0) {
        actor.misfireFrenzyTriggersThisRound += 1;
        const pick = rng.pick(avail)!;
        events.push({
          type: 'relic_trigger',
          round: currentRound,
          side: actor.side,
          relicId: 'misfire_frenzy',
          text: '走火入魔触发额外射击',
        });
        executeBullet(actor, wheelIndex, pick.idx, pick.b.cardId, pick.b.star, {
          slotOrder: -1,
          isExtra: true,
          extraReason: '走火入魔',
          depth: depth + 1,
          consumeIfNonPersistent: true,
        });
      }
    }
  };

  const applyMove = (
    actor: RuntimeActor,
    delta: number,
    opts?: { forcedByOpponent?: boolean },
  ): { appliedDelta: number; overflow: boolean; blockedBySluggish: boolean } => {
    if (ended || delta === 0) return { appliedDelta: 0, overflow: false, blockedBySluggish: false };
    const enemy = getEnemy(actor);

    // 【截击射击】对手每次尝试移动（含被抑制）立即造成伤害
    if (enemy.statuses.intercept_move > 0) {
      dealDamage(enemy, enemy.statuses.intercept_move, '截击射击', {
        isAttack: false,
        noReflect: true,
      });
      if (checkDeaths()) return { appliedDelta: 0, overflow: false, blockedBySluggish: false };
    }

    // 【迟滞】抑制下一次移动尝试
    if (actor.statuses.sluggish > 0) {
      actor.statuses.sluggish -= 1;
      actor.moveBlockedThisRound = true;
      events.push({
        type: 'move_blocked',
        round: currentRound,
        side: actor.side,
        reason: 'sluggish',
        attemptedDelta: delta,
        player: toView(player),
        opponent: toView(opponent),
      });

      // 【压制封锁】金卡被动：每当对手移动被抑制时，获得4格挡并打6（按层数倍增）
      if (enemy.statuses.suppression_lock > 0) {
        const stacks = enemy.statuses.suppression_lock;
        gainBlock(enemy, 4 * stacks, '压制封锁');
        dealDamage(enemy, 6 * stacks, '压制封锁', { isAttack: false, noReflect: true });
        if (checkDeaths()) return { appliedDelta: 0, overflow: false, blockedBySluggish: true };
      }

      // 饰品：铁丝网靴
      if (enemy.accessories.has('barbed_boots')) {
        events.push({
          type: 'relic_trigger',
          round: currentRound,
          side: enemy.side,
          relicId: 'barbed_boots',
          text: '铁丝网靴：力量 +2',
        });
        addStatus(enemy, 'strength', 2);
      }

      return { appliedDelta: 0, overflow: false, blockedBySluggish: true };
    }

    const from = actor.cell;
    const attemptedTo = from + delta;
    const clampedTo = Math.max(1, Math.min(3, attemptedTo)) as 1 | 2 | 3;
    const overflow = attemptedTo < 1 || attemptedTo > 3;
    const appliedDelta = clampedTo - from;
    actor.cell = clampedTo;

    events.push({
      type: 'move',
      round: currentRound,
      side: actor.side,
      from,
      to: clampedTo,
      attemptedDelta: delta,
      overflow,
      forcedByOpponent: Boolean(opts?.forcedByOpponent),
      player: toView(player),
      opponent: toView(opponent),
    });

    if (appliedDelta > 0) {
      // 仅统计实际向前移动格数（滑铲受益，可被【迟滞】克制）
      if (!opts?.forcedByOpponent) {
        actor.forwardMovedThisRound += appliedDelta;
      }
      // 死亡舞步
      if (actor.statuses.death_dance > 0) {
        for (let i = 0; i < appliedDelta; i++) {
          dealDamage(actor, actor.statuses.death_dance, '死亡舞步', {
            isAttack: false,
            noReflect: true,
          });
          if (checkDeaths()) return { appliedDelta, overflow, blockedBySluggish: false };
        }
      }
      // 英勇冲锋
      if (actor.statuses.heroic_charge > 0) {
        addStatus(actor, 'temp_strength', actor.statuses.heroic_charge * appliedDelta);
      }
      // 刺刀饰品：移动到第3格
      if (from !== 3 && clampedTo === 3 && actor.accessories.has('bayonet')) {
        events.push({
          type: 'relic_trigger',
          round: currentRound,
          side: actor.side,
          relicId: 'bayonet',
          text: '刺刀突刺：8点伤害',
        });
        dealDamage(actor, 8, '刺刀', { isAttack: false, noReflect: true });
        checkDeaths();
      }
    } else if (appliedDelta < 0) {
      // 绝望舞步
      if (actor.statuses.despair_dance > 0) {
        gainBlock(actor, actor.statuses.despair_dance * Math.abs(appliedDelta), '绝望舞步');
      }
    }

    return { appliedDelta, overflow, blockedBySluggish: false };
  };

  const applyWander = (actor: RuntimeActor, steps: number) => {
    for (let i = 0; i < steps; i++) {
      if (ended) return;
      const dir = rng.int(0, 1) === 0 ? -1 : 1;
      applyMove(actor, dir);
    }
  };

  const checkInfiniteRoulette = (actor: RuntimeActor, wheelIndex: number) => {
    if (ended || actor.statuses.infinite_roulette <= 0) return;
    const w = actor.wheels[wheelIndex];
    if (!w || !w.unlocked || w.reloadedByInfinite) return;
    const hasAvail = w.bullets.some((b) => !b.consumed);
    if (!hasAvail && w.bullets.some((b) => !b.temporary)) {
      w.reloadedByInfinite = true;
      let restored = 0;
      for (const b of w.bullets) {
        if (!b.temporary && b.consumed) {
          b.consumed = false;
          restored++;
        }
      }
      events.push({
        type: 'reload_wheel',
        round: currentRound,
        side: actor.side,
        wheelIndex,
        restoredCount: restored,
      });
      addStatus(actor, 'strength', 2 * actor.statuses.infinite_roulette);
    }
  };

  const consumeEntry = (actor: RuntimeActor, wheelIndex: number, entryIndex: number) => {
    const w = actor.wheels[wheelIndex];
    if (!w || entryIndex < 0 || entryIndex >= w.bullets.length) return;
    const entry = w.bullets[entryIndex];
    if (entry.consumed) return;
    const def = getCardDef(entry.cardId);
    const forceConsumeByGunOne = actor.gunRelic === 'gun_one' && wheelIndex === 3;
    if (!def || !def.persistent || forceConsumeByGunOne) {
      entry.consumed = true;
      events.push({
        type: 'consume',
        round: currentRound,
        side: actor.side,
        wheelIndex,
        cardId: entry.cardId,
      });
      checkInfiniteRoulette(actor, wheelIndex);
    }
  };

  const isBarrageReady = (actor: RuntimeActor): boolean => {
    const enemy = getEnemy(actor);
    return enemy.hp <= Math.floor(enemy.maxHp * 0.5) || enemy.blockBrokenThisRound;
  };

  const onBarrageTriggered = (actor: RuntimeActor, wheelIndex: number) => {
    if (actor.accessories.has('veteran_goggles')) {
      events.push({
        type: 'relic_trigger',
        round: currentRound,
        side: actor.side,
        relicId: 'veteran_goggles',
        text: '老兵护目镜：回复4点生命',
      });
      healActor(actor, 4, '老兵护目镜');
    }
    // 叁之枪：该弹匣内子弹触发补射时额外打8
    if (actor.gunRelic === 'gun_three' && wheelIndex === 3) {
      events.push({
        type: 'relic_trigger',
        round: currentRound,
        side: actor.side,
        relicId: 'gun_three',
        text: '叁之枪补射追击：8点伤害',
      });
      dealDamage(actor, 8, '叁之枪', { isAttack: false, noReflect: true });
      checkDeaths();
    }
  };

  const isAttackCard = (cardId: string): boolean => {
    const attackIds = new Set([
      'attack',
      'gunslinger_01',
      'gunslinger_02',
      'gunslinger_03',
      'gunslinger_04',
      'gunslinger_05',
      'gunslinger_06',
      'gunslinger_07',
      'gunslinger_08',
      'gunslinger_09',
      'gunslinger_10',
      'gunslinger_12',
      'gunslinger_15',
      'gunslinger_16',
      'gunslinger_17',
      'gunslinger_18',
      'gunslinger_20',
      'gunslinger_22',
      'pvp_01',
      'pvp_03',
      'pvp_05',
      'pvp_06',
      'pvp_07',
      'ext_01',
      'ext_03',
      'ext_04',
      'ext_06',
      'ext_07',
      'ext_09',
    ]);
    return attackIds.has(cardId);
  };

  const executeBullet = (
    actor: RuntimeActor,
    wheelIndex: number,
    entryIndex: number,
    cardId: string,
    star: StarLevel,
    opts: {
      slotOrder: number;
      isExtra: boolean;
      extraReason?: string;
      depth: number;
      consumeIfNonPersistent: boolean;
      isDoubleCopy?: boolean;
    },
  ) => {
    if (ended || opts.depth > MAX_RECURSION_DEPTH) return;
    const def = getCardDef(cardId);
    if (!def) return;

    const enemy = getEnemy(actor);
    const S = (base: number) => scaleStarValue(base, star);
    const heavyBonus = def.persistent && actor.accessories.has('heavy_barrel') ? 2 : 0;
    const gunOneMult = actor.gunRelic === 'gun_one' && wheelIndex === 3 ? 1.45 : 1;

    const isAtk = isAttackCard(cardId);
    const isFirstAttack = isAtk && actor.attacksPlayedThisRound === 0;
    const barragePre = isBarrageReady(actor);

    events.push({
      type: 'fire_bullet',
      round: currentRound,
      slotOrder: opts.slotOrder,
      wheelIndex,
      side: actor.side,
      cardId,
      star,
      isExtra: opts.isExtra,
      extraReason: opts.extraReason,
      barrageTriggered: barragePre && def.tags.includes('补射'),
    });

    // 贰之枪：该弹匣内子弹发动前额外触发游走1
    if (actor.gunRelic === 'gun_two' && wheelIndex === 3 && !opts.isDoubleCopy) {
      applyWander(actor, 1);
      if (ended) return;
    }

    const doDmg = (
      base: number,
      extraOpts?: { pierceHalf?: boolean; doubleBlockDamage?: boolean },
    ) =>
      dealDamage(actor, base + heavyBonus, def.name, {
        isAttack: true,
        damageMult: gunOneMult,
        ...extraOpts,
      });

    const doBlk = (base: number) => gainBlock(actor, base + heavyBonus, def.name, gunOneMult);

    switch (cardId) {
      case 'dud':
        break;

      case 'attack':
        applyMove(actor, 1);
        if (!ended) doDmg(S(6));
        break;

      case 'defend':
        applyMove(actor, -1);
        if (!ended) doBlk(S(5));
        break;

      case 'gunslinger_01': {
        applyMove(actor, 1);
        if (ended) break;
        const amt = actor.cell === 1 ? S(11) : actor.cell === 2 ? S(16) : S(22);
        doDmg(amt);
        break;
      }

      case 'gunslinger_02': {
        const mv = applyMove(actor, 2);
        if (ended) break;
        doDmg(S(9));
        if (!ended && mv.overflow) {
          doDmg(S(4));
        }
        break;
      }

      case 'gunslinger_03':
        applyMove(actor, 1);
        for (let i = 0; i < 2 && !ended; i++) {
          doDmg(S(5));
          checkDeaths();
        }
        break;

      case 'gunslinger_04':
        doDmg(isFirstAttack ? S(38) : S(14));
        break;

      case 'gunslinger_05': {
        const base = actor.block;
        const mult = isFirstAttack ? 2 : 1;
        doDmg(scaleStarValue(base, star) * mult);
        break;
      }

      case 'gunslinger_06':
        applyWander(actor, 1);
        if (!ended) doDmg(S(11));
        if (!ended) applyWander(actor, 1);
        break;

      case 'gunslinger_07':
        applyWander(actor, 1);
        applySelfDamage(actor, 3, def.name, wheelIndex, opts.depth);
        if (!ended) doDmg(S(14));
        if (!ended && getDistance(actor, enemy) <= 2) {
          doDmg(S(7));
        }
        break;

      case 'gunslinger_08':
        applyWander(actor, 1);
        applySelfDamage(actor, 3, def.name, wheelIndex, opts.depth);
        if (!ended) {
          doDmg(S(10));
          actor.scheduledNextRound.push({
            type: 'damage',
            amount: S(10),
            label: '待击保管',
          });
        }
        break;

      case 'gunslinger_09':
        applyWander(actor, 1);
        applySelfDamage(actor, 3, def.name, wheelIndex, opts.depth);
        for (let i = 0; i < 3 && !ended; i++) {
          doDmg(S(5));
          checkDeaths();
        }
        break;

      case 'gunslinger_10': {
        applyWander(actor, 1);
        applySelfDamage(actor, 3, def.name, wheelIndex, opts.depth);
        if (!ended) {
          const w = actor.wheels[wheelIndex];
          const availCount = w ? w.bullets.filter((b) => !b.consumed).length : 0;
          doDmg(availCount * S(3));
        }
        break;
      }

      case 'gunslinger_11': {
        applyWander(actor, 1);
        applySelfDamage(actor, 3, def.name, wheelIndex, opts.depth);
        if (!ended && opts.depth < MAX_RECURSION_DEPTH) {
          const w = actor.wheels[wheelIndex];
          const candidates = (w?.bullets ?? [])
            .map((b, idx) => ({ b, idx }))
            .filter((x) => !x.b.consumed && x.idx !== entryIndex && x.b.cardId !== 'dud');
          const picked = rng.shuffle(candidates).slice(0, 2);
          for (const p of picked) {
            if (ended) break;
            executeBullet(actor, wheelIndex, p.idx, p.b.cardId, p.b.star, {
              slotOrder: opts.slotOrder,
              isExtra: true,
              extraReason: def.name,
              depth: opts.depth + 1,
              consumeIfNonPersistent: true,
            });
          }
        }
        break;
      }

      case 'gunslinger_12': {
        applyWander(actor, 1);
        applySelfDamage(actor, 3, def.name, wheelIndex, opts.depth);
        if (!ended) doDmg(S(9));
        if (!ended && !checkDeaths() && opts.depth < MAX_RECURSION_DEPTH) {
          const w = actor.wheels[wheelIndex];
          const candidates = (w?.bullets ?? [])
            .map((b, idx) => ({ b, idx }))
            .filter((x) => !x.b.consumed && x.idx !== entryIndex && x.b.cardId !== 'dud');
          const pick = rng.pick(candidates);
          if (pick) {
            executeBullet(actor, wheelIndex, pick.idx, pick.b.cardId, pick.b.star, {
              slotOrder: opts.slotOrder,
              isExtra: true,
              extraReason: def.name,
              depth: opts.depth + 1,
              consumeIfNonPersistent: true,
            });
          }
        }
        break;
      }

      case 'gunslinger_13': {
        applyWander(actor, 1);
        applySelfDamage(actor, 3, def.name, wheelIndex, opts.depth);
        if (!ended && opts.depth < MAX_RECURSION_DEPTH) {
          for (const otherWi of actor.executionOrder) {
            if (otherWi === wheelIndex || ended) continue;
            const w = actor.wheels[otherWi];
            const candidates = (w?.bullets ?? [])
              .map((b, idx) => ({ b, idx }))
              .filter((x) => !x.b.consumed && x.b.cardId !== 'dud');
            const pick = rng.pick(candidates);
            if (pick) {
              executeBullet(actor, otherWi, pick.idx, pick.b.cardId, pick.b.star, {
                slotOrder: opts.slotOrder,
                isExtra: true,
                extraReason: def.name,
                depth: opts.depth + 1,
                consumeIfNonPersistent: true,
              });
            }
          }
        }
        break;
      }

      case 'gunslinger_14': {
        applyWander(actor, 1);
        applySelfDamage(actor, 3, def.name, wheelIndex, opts.depth);
        if (!ended && opts.depth < MAX_RECURSION_DEPTH) {
          const consumedPool: Array<{ wi: number; idx: number; b: RuntimeBullet }> = [];
          for (const wi of actor.executionOrder) {
            const w = actor.wheels[wi];
            w?.bullets.forEach((b, idx) => {
              if (b.consumed && !b.temporary && b.cardId !== 'dud') {
                consumedPool.push({ wi, idx, b });
              }
            });
          }
          const pick = rng.pick(consumedPool);
          if (pick) {
            executeBullet(actor, pick.wi, pick.idx, pick.b.cardId, pick.b.star, {
              slotOrder: opts.slotOrder,
              isExtra: true,
              extraReason: def.name,
              depth: opts.depth + 1,
              consumeIfNonPersistent: false,
            });
          }
        }
        break;
      }

      case 'gunslinger_15':
        applyMove(actor, 1);
        if (!ended) doDmg(S(19), { pierceHalf: true });
        if (!ended && !checkDeaths()) {
          applyMove(enemy, -1, { forcedByOpponent: true });
        }
        break;

      case 'gunslinger_16':
        applyMove(actor, 1);
        if (!ended) doDmg(S(17));
        break;

      case 'gunslinger_17': {
        applyMove(actor, 1);
        if (!ended) doDmg(S(7));
        if (!ended && !checkDeaths() && (barragePre || isBarrageReady(actor))) {
          onBarrageTriggered(actor, wheelIndex);
          if (!ended) {
            applyMove(actor, 1);
            if (!ended) doDmg(S(7));
          }
        }
        break;
      }

      case 'gunslinger_18':
        doDmg(S(8));
        if (!ended) doBlk(S(5));
        break;

      case 'gunslinger_19':
        addStatus(actor, 'death_dance', S(7));
        break;

      case 'gunslinger_20':
        applyMove(actor, 2);
        if (!ended && actor.forwardMovedThisRound > 0) {
          doDmg(actor.forwardMovedThisRound * S(5));
        }
        break;

      case 'gunslinger_21':
        addStatus(actor, 'heroic_charge', S(4));
        break;

      case 'gunslinger_22':
        applyMove(actor, 1);
        for (let i = 0; i < 3 && !ended; i++) {
          const res = doDmg(S(4));
          if (res.unblocked && !ended) {
            doBlk(S(6));
          }
          checkDeaths();
        }
        break;

      case 'gunslinger_23':
        applyMove(actor, 1);
        if (!ended) doBlk(S(10));
        if (!ended && isBarrageReady(actor)) {
          onBarrageTriggered(actor, wheelIndex);
          if (actor.side === 'player' && !actor.bountyTriggered) {
            actor.bountyTriggered = true;
            postBattleRewards.extraMailBullets += 2;
          }
        }
        break;

      case 'gunslinger_24':
        applyMove(actor, -1);
        if (!ended) doBlk(S(10));
        if (!ended && isBarrageReady(actor)) {
          onBarrageTriggered(actor, wheelIndex);
          if (actor.side === 'player' && !actor.expTriggered) {
            actor.expTriggered = true;
            postBattleRewards.guaranteedRareMail = true;
          }
        }
        break;

      case 'gunslinger_25':
        applyMove(actor, -1);
        if (!ended) doBlk(S(10));
        if (!ended && isBarrageReady(actor)) {
          onBarrageTriggered(actor, wheelIndex);
          if (actor.side === 'player' && !actor.reflectDiscountTriggered) {
            actor.reflectDiscountTriggered = true;
            postBattleRewards.forgeDiscount += 1;
          }
        }
        break;

      case 'gunslinger_26':
        applyMove(actor, -1);
        if (!ended) doBlk(S(13));
        if (!ended && isBarrageReady(actor)) {
          onBarrageTriggered(actor, wheelIndex);
          actor.scheduledNextRound.push({
            type: 'block',
            amount: S(13),
            label: '警惕',
          });
        }
        break;

      case 'gunslinger_27':
        applyMove(actor, -1);
        if (!ended) doBlk(S(7));
        break;

      case 'gunslinger_28':
        doBlk(S(12));
        if (!ended) {
          if (actor.cell === 1) {
            applyMove(actor, 2);
          } else if (actor.cell === 3) {
            applyMove(actor, -2);
          } else {
            applyWander(actor, 1);
            if (!ended) doBlk(S(6));
          }
        }
        break;

      case 'gunslinger_29':
        if (actor.cell > 1) {
          applyMove(actor, 1 - actor.cell);
        }
        applySelfDamage(actor, 3, def.name, wheelIndex, opts.depth);
        if (!ended) doBlk(S(24));
        break;

      case 'gunslinger_30':
        applyMove(actor, -1);
        if (!ended) doBlk(S(10));
        if (!ended) addStatus(actor, 'reflect_next_hit', S(8));
        break;

      case 'gunslinger_31':
        applyWander(actor, 1);
        if (!ended) doBlk(S(7));
        break;

      case 'gunslinger_32':
        doBlk(S(16));
        break;

      case 'gunslinger_33':
        doBlk(S(8));
        if (!ended) addStatus(actor, 'next_attack_double', 1);
        break;

      case 'gunslinger_34':
        addStatus(enemy, 'halve_next_attack', 1);
        break;

      case 'gunslinger_35':
        applyMove(actor, -1);
        if (!ended) {
          doBlk(S(9));
          actor.scheduledNextRound.push({
            type: 'block',
            amount: S(7),
            label: '掩蔽',
          });
        }
        break;

      case 'gunslinger_36':
        addStatus(actor, 'next_hit_zero', 1);
        if (!actor.hatLost) {
          actor.hatLost = true;
          events.push({ type: 'hat_lost', round: currentRound, side: actor.side });
        }
        break;

      case 'gunslinger_37':
        addStatus(actor, 'despair_dance', S(6));
        break;

      // ================= D类：PvP博弈新子弹 =================
      case 'pvp_01':
        applyMove(actor, 1);
        if (!ended) doDmg(S(6));
        if (!ended && !checkDeaths()) addStatus(enemy, 'sluggish', 1);
        break;

      case 'pvp_02':
        applyMove(actor, -1);
        if (!ended) doBlk(S(6));
        if (!ended) addStatus(enemy, 'sluggish', 1);
        break;

      case 'pvp_03': {
        const empowered = enemy.statuses.sluggish > 0 || enemy.moveBlockedThisRound;
        doDmg(empowered ? S(18) : S(10));
        if (!ended && !checkDeaths() && empowered) {
          addStatus(enemy, 'sluggish', 1);
        }
        break;
      }

      case 'pvp_04':
        doBlk(S(7));
        if (!ended) addStatus(actor, 'intercept_move', S(5));
        break;

      case 'pvp_05': {
        doDmg(S(10));
        if (!ended && !checkDeaths()) {
          if (enemy.cell === 1) {
            doDmg(S(6));
            if (!ended && !checkDeaths()) addStatus(enemy, 'sluggish', 1);
          } else {
            applyMove(enemy, -1, { forcedByOpponent: true });
          }
        }
        break;
      }

      case 'pvp_06':
        doDmg(S(9));
        if (!ended && !checkDeaths()) {
          applyMove(enemy, 1, { forcedByOpponent: true });
          if (!ended && getDistance(actor, enemy) <= 2) {
            doBlk(S(10));
          }
        }
        break;

      case 'pvp_07': {
        doDmg(S(7));
        if (!ended && !checkDeaths()) {
          const activeEnemyWheels = enemy.executionOrder.filter((wi) => enemy.wheels[wi]?.unlocked);
          const targetWi = rng.pick(activeEnemyWheels);
          if (targetWi !== undefined) {
            enemy.wheels[targetWi].bullets.push({
              cardId: 'dud',
              star: 1,
              consumed: false,
              temporary: true,
            });
            events.push({
              type: 'insert_dud',
              round: currentRound,
              target: enemy.side,
              wheelIndex: targetWi,
            });
          }
        }
        break;
      }

      case 'pvp_08':
        addStatus(actor, 'suppression_lock', star);
        break;

      // ================= E类：生态扩充与续航子弹 =================
      case 'ext_01':
        for (let i = 0; i < 2 && !ended; i++) {
          doDmg(S(3));
          checkDeaths();
        }
        break;

      case 'ext_02':
        applyMove(actor, 1);
        if (!ended) doBlk(S(9));
        break;

      case 'ext_03':
        applyWander(actor, 1);
        applySelfDamage(actor, 2, def.name, wheelIndex, opts.depth);
        if (!ended) doDmg(S(8));
        break;

      case 'ext_04':
        doDmg(S(6));
        if (!ended && !checkDeaths() && (barragePre || isBarrageReady(actor))) {
          onBarrageTriggered(actor, wheelIndex);
          if (!ended) {
            doBlk(S(5));
            applyMove(actor, 1);
          }
        }
        break;

      case 'ext_05':
        applyMove(actor, 1);
        if (!ended) doBlk(S(10));
        if (!ended) addStatus(enemy, 'sluggish', 1);
        break;

      case 'ext_06':
        doDmg(S(14), { doubleBlockDamage: true });
        if (!ended && !checkDeaths() && (barragePre || isBarrageReady(actor))) {
          onBarrageTriggered(actor, wheelIndex);
          if (!ended) addStatus(actor, 'strength', S(2));
        }
        break;

      case 'ext_07':
        applyMove(actor, -1);
        if (!ended) {
          const dist = getDistance(actor, enemy);
          doDmg(dist >= 4 ? S(23) : S(13));
        }
        break;

      case 'ext_08': {
        doBlk(S(9));
        const priorCount = actor.bulletsFiredThisRound.length;
        if (!ended && priorCount > 0) {
          doBlk(priorCount * S(3));
          doDmg(priorCount * S(2));
        }
        break;
      }

      case 'ext_09': {
        doDmg(S(5));
        if (!ended && !checkDeaths() && wheelIndex >= 0) {
          const w = actor.wheels[wheelIndex];
          const consumedInWheel = (w?.bullets ?? []).filter((b) => b.consumed && !b.temporary);
          const target = rng.pick(consumedInWheel);
          if (target) {
            target.consumed = false;
            events.push({
              type: 'recycle',
              round: currentRound,
              side: actor.side,
              wheelIndex,
              cardId: target.cardId,
              sourceLabel: def.name,
            });
          }
        }
        break;
      }

      case 'ext_10':
        addStatus(actor, 'infinite_roulette', star);
        break;
    }

    // 爆炸底火饰品：打出一次性子弹且距离 <= 2，额外打4
    if (
      !ended &&
      !def.persistent &&
      cardId !== 'dud' &&
      actor.accessories.has('explosive_primer') &&
      getDistance(actor, enemy) <= 2
    ) {
      events.push({
        type: 'relic_trigger',
        round: currentRound,
        side: actor.side,
        relicId: 'explosive_primer',
        text: '爆炸底火：额外造成4点伤害',
      });
      dealDamage(actor, 4, '爆炸底火', { isAttack: false, noReflect: true });
    }

    checkDeaths();

    if (!opts.isDoubleCopy) {
      if (isAtk) actor.attacksPlayedThisRound += 1;
      if (cardId !== 'dud') {
        actor.bulletsFiredThisRound.push({ cardId, star, wheelIndex });
      }
    }

    // 【凝神】本回合下次攻击发动两次
    if (
      !ended &&
      isAtk &&
      !opts.isDoubleCopy &&
      actor.statuses.next_attack_double > 0 &&
      opts.depth < MAX_RECURSION_DEPTH
    ) {
      actor.statuses.next_attack_double -= 1;
      events.push({
        type: 'status',
        round: currentRound,
        target: actor.side,
        status: 'next_attack_double',
        delta: -1,
        total: actor.statuses.next_attack_double,
        player: toView(player),
        opponent: toView(opponent),
      });
      executeBullet(actor, wheelIndex, entryIndex, cardId, star, {
        slotOrder: opts.slotOrder,
        isExtra: true,
        extraReason: '凝神连射',
        depth: opts.depth + 1,
        consumeIfNonPersistent: false,
        isDoubleCopy: true,
      });
    }

    // 肆之枪：第4弹匣子弹发动时自伤3并随机复射1枚本回合已打出的其它子弹
    if (
      !ended &&
      !opts.isDoubleCopy &&
      actor.gunRelic === 'gun_four' &&
      wheelIndex === 3 &&
      opts.depth < MAX_RECURSION_DEPTH
    ) {
      applySelfDamage(actor, 3, '肆之枪', wheelIndex, opts.depth);
      if (!ended) {
        const others = actor.bulletsFiredThisRound.filter((x) => x.wheelIndex !== 3);
        const pick = rng.pick(others);
        if (pick) {
          events.push({
            type: 'relic_trigger',
            round: currentRound,
            side: actor.side,
            relicId: 'gun_four',
            text: `肆之枪追射：${getCardDef(pick.cardId)?.name ?? pick.cardId}`,
          });
          executeBullet(actor, pick.wheelIndex, -1, pick.cardId, pick.star, {
            slotOrder: opts.slotOrder,
            isExtra: true,
            extraReason: '肆之枪追射',
            depth: opts.depth + 1,
            consumeIfNonPersistent: false,
            isDoubleCopy: true,
          });
        }
      }
    }

    // 默认消耗结算（战斗未结束时才继续记录消耗与重装填事件）
    if (!ended && opts.consumeIfNonPersistent && !opts.isDoubleCopy && entryIndex >= 0) {
      consumeEntry(actor, wheelIndex, entryIndex);
    }
  };

  const rollForActor = (
    actor: RuntimeActor,
    round: number,
  ): {
    picks: Array<{ wheelIndex: number; entryIndex: number; cardId: string; star: StarLevel } | null>;
    views: BattleRollSlotView[];
    comboBonus: { kind: 'triple' | 'twin'; cardId: string; star: StarLevel } | null;
  } => {
    const picks: Array<{
      wheelIndex: number;
      entryIndex: number;
      cardId: string;
      star: StarLevel;
    } | null> = [];
    const views: BattleRollSlotView[] = [];
    const counts = new Map<string, { count: number; maxStar: StarLevel }>();

    // 零之枪封印弹匣1时，战斗轮次仍保留 0 号位作为空/封印槽，确保对手弹匣1先于我方弹匣2开枪
    const rollOrder = actor.gunRelic === 'gun_zero' ? [0, 1, 2] : actor.executionOrder;

    for (const wi of rollOrder) {
      const w = actor.wheels[wi];
      if (!w || !w.unlocked) {
        picks.push(null);
        views.push({ wheelIndex: wi, cardId: null, star: null, emptyOrLocked: true });
        continue;
      }
      const avail = w.bullets
        .map((b, idx) => ({ b, idx }))
        .filter((x) => !x.b.consumed);
      if (avail.length === 0) {
        picks.push(null);
        views.push({ wheelIndex: wi, cardId: null, star: null, emptyOrLocked: true });
        continue;
      }
      // 子弹护身符：第1回合优先抽首枚未消耗子弹
      const chosen =
        round === 1 && actor.accessories.has('bullet_charm') ? avail[0] : rng.pick(avail)!;
      picks.push({
        wheelIndex: wi,
        entryIndex: chosen.idx,
        cardId: chosen.b.cardId,
        star: chosen.b.star,
      });
      views.push({
        wheelIndex: wi,
        cardId: chosen.b.cardId,
        star: chosen.b.star,
        emptyOrLocked: false,
      });

      if (chosen.b.cardId !== 'dud') {
        const prev = counts.get(chosen.b.cardId);
        if (!prev) {
          counts.set(chosen.b.cardId, { count: 1, maxStar: chosen.b.star });
        } else {
          prev.count += 1;
          if (chosen.b.star > prev.maxStar) prev.maxStar = chosen.b.star;
        }
      }
    }

    let comboBonus: { kind: 'triple' | 'twin'; cardId: string; star: StarLevel } | null = null;
    for (const [cardId, info] of counts.entries()) {
      if (info.count >= 3) {
        comboBonus = { kind: 'triple', cardId, star: info.maxStar };
        break;
      }
    }
    if (!comboBonus && actor.accessories.has('twin_trigger')) {
      for (const [cardId, info] of counts.entries()) {
        if (info.count === 2) {
          comboBonus = { kind: 'twin', cardId, star: info.maxStar };
          break;
        }
      }
    }

    return { picks, views, comboBonus };
  };

  // ================= 战斗开始 =================
  events.push({
    type: 'battle_start',
    playerName: player.name,
    opponentName: opponent.name,
    playerMaxHp: player.maxHp,
    opponentMaxHp: opponent.maxHp,
    player: toView(player),
    opponent: toView(opponent),
  });

  // 双方初始即全空弹匣 -> 直接判平局（真实玩家胜）
  checkBothEmptyDraw();

  const MAX_ROUNDS = 40;
  while (!ended && currentRound < MAX_ROUNDS) {
    currentRound += 1;

    for (const actor of [player, opponent]) {
      actor.block = 0;
      actor.statuses.temp_strength = 0;
      actor.statuses.next_attack_double = 0;
      actor.statuses.heroic_charge = 0;
      actor.statuses.reflect_next_hit = 0;
      actor.statuses.intercept_move = 0;
      actor.attacksPlayedThisRound = 0;
      actor.forwardMovedThisRound = 0;
      actor.bulletsFiredThisRound = [];
      actor.moveBlockedThisRound = false;
      actor.blockBrokenThisRound = false;
      actor.misfireFrenzyTriggersThisRound = 0;
    }

    events.push({
      type: 'round_start',
      round: currentRound,
      player: toView(player),
      opponent: toView(opponent),
    });

    // 回合开始饰品触发
    for (const actor of [player, opponent]) {
      if (ended) break;
      if (currentRound === 1 && actor.accessories.has('black_powder_can')) {
        events.push({
          type: 'relic_trigger',
          round: currentRound,
          side: actor.side,
          relicId: 'black_powder_can',
          text: '黑火药罐：失去4点生命（力量 +3）',
        });
        applySelfDamage(actor, 4, '黑火药罐', -1, 0);
        if (checkDeaths()) break;
      }
      if (currentRound === 3 && actor.accessories.has('quick_loader')) {
        let anyRestored = false;
        for (const wi of actor.executionOrder) {
          const w = actor.wheels[wi];
          const consumed = (w?.bullets ?? []).filter((b) => b.consumed && !b.temporary);
          const pick = rng.pick(consumed);
          if (pick) {
            pick.consumed = false;
            anyRestored = true;
            events.push({
              type: 'recycle',
              round: currentRound,
              side: actor.side,
              wheelIndex: wi,
              cardId: pick.cardId,
              sourceLabel: '快速装填带',
            });
          }
        }
        if (anyRestored) {
          events.push({
            type: 'relic_trigger',
            round: currentRound,
            side: actor.side,
            relicId: 'quick_loader',
            text: '快速装填带恢复弹药',
          });
        }
      }
      if (actor.accessories.has('spare_drum')) {
        const c = countConsumedBullets(actor);
        if (c > 0) {
          gainBlock(actor, c, '备用弹鼓');
        }
      }
    }
    if (ended) break;

    // 延迟效果结算（玩家先、快照后）
    for (const actor of [player, opponent]) {
      if (ended) break;
      const queued = actor.scheduledNextRound;
      actor.scheduledNextRound = [];
      for (const act of queued) {
        if (ended) break;
        if (act.type === 'block') {
          gainBlock(actor, act.amount, act.label);
        } else {
          dealDamage(actor, act.amount, act.label, { isAttack: true });
          checkDeaths();
        }
      }
    }
    if (ended) break;

    // 检查双方均空膛平局
    if (checkBothEmptyDraw()) break;

    // 个体死斗疲劳：第10回合起，或该玩家活跃弹匣子弹全部打空时提前触发
    const pFatigueReason =
      countAvailableBullets(player) === 0
        ? 'empty_magazines'
        : currentRound >= FATIGUE_START_ROUND
          ? 'round_limit'
          : null;
    const oFatigueReason =
      countAvailableBullets(opponent) === 0
        ? 'empty_magazines'
        : currentRound >= FATIGUE_START_ROUND
          ? 'round_limit'
          : null;

    if (pFatigueReason) {
      player.fatigueTicks += 1;
      const amt = player.fatigueTicks * 5;
      player.hp = Math.max(0, player.hp - amt);
      events.push({
        type: 'fatigue',
        round: currentRound,
        side: 'player',
        amount: amt,
        reason: pFatigueReason,
        player: toView(player),
        opponent: toView(opponent),
      });
    }
    if (oFatigueReason) {
      opponent.fatigueTicks += 1;
      const amt = opponent.fatigueTicks * 5;
      opponent.hp = Math.max(0, opponent.hp - amt);
      events.push({
        type: 'fatigue',
        round: currentRound,
        side: 'opponent',
        amount: amt,
        reason: oFatigueReason,
        player: toView(player),
        opponent: toView(opponent),
      });
    }
    if (checkDeaths()) break;

    // 同步摇奖
    const pRoll = rollForActor(player, currentRound);
    const oRoll = rollForActor(opponent, currentRound);
    events.push({
      type: 'roll',
      round: currentRound,
      playerRoll: pRoll.views,
      opponentRoll: oRoll.views,
    });

    // 固定逐槽交替：玩家轮1 -> 快照轮1 -> 玩家轮2 -> 快照轮2 ...
    const maxSlots = Math.max(pRoll.picks.length, oRoll.picks.length);
    for (let slot = 0; slot < maxSlots && !ended; slot++) {
      const pPick = pRoll.picks[slot] ?? null;
      if (pPick) {
        const repeat = player.gunRelic === 'gun_zero' ? 2 : 1;
        for (let r = 0; r < repeat && !ended; r++) {
          executeBullet(player, pPick.wheelIndex, pPick.entryIndex, pPick.cardId, pPick.star, {
            slotOrder: slot,
            isExtra: r > 0,
            extraReason: r > 0 ? '零之枪超频' : undefined,
            depth: 0,
            consumeIfNonPersistent: r === 0,
            isDoubleCopy: r > 0,
          });
        }
      }
      if (ended) break;

      const oPick = oRoll.picks[slot] ?? null;
      if (oPick) {
        const repeat = opponent.gunRelic === 'gun_zero' ? 2 : 1;
        for (let r = 0; r < repeat && !ended; r++) {
          executeBullet(opponent, oPick.wheelIndex, oPick.entryIndex, oPick.cardId, oPick.star, {
            slotOrder: slot,
            isExtra: r > 0,
            extraReason: r > 0 ? '零之枪超频' : undefined,
            depth: 0,
            consumeIfNonPersistent: r === 0,
            isDoubleCopy: r > 0,
          });
        }
      }
    }
    if (ended) break;

    // 三连 / 双联扳机额外结算（先玩家后快照）
    for (const [actor, rollInfo] of [
      [player, pRoll],
      [opponent, oRoll],
    ] as const) {
      if (ended || !rollInfo.comboBonus) continue;
      if (rollInfo.comboBonus.kind === 'triple') {
        events.push({
          type: 'triple_combo',
          round: currentRound,
          side: actor.side,
          cardId: rollInfo.comboBonus.cardId,
          star: rollInfo.comboBonus.star,
        });
      } else {
        events.push({
          type: 'relic_trigger',
          round: currentRound,
          side: actor.side,
          relicId: 'twin_trigger',
          text: `双联扳机：额外发动 ${getCardDef(rollInfo.comboBonus.cardId)?.name ?? ''}`,
        });
      }
      executeBullet(actor, -1, -1, rollInfo.comboBonus.cardId, rollInfo.comboBonus.star, {
        slotOrder: maxSlots,
        isExtra: true,
        extraReason: rollInfo.comboBonus.kind === 'triple' ? '三连狂热' : '双联扳机',
        depth: 1,
        consumeIfNonPersistent: false,
        isDoubleCopy: true,
      });
    }
    if (ended) break;

    // 回合结束饰品：反冲装置
    for (const actor of [player, opponent]) {
      if (ended) break;
      if (actor.accessories.has('recoil_stabilizer') && (actor.cell === 1 || actor.cell === 3)) {
        events.push({
          type: 'relic_trigger',
          round: currentRound,
          side: actor.side,
          relicId: 'recoil_stabilizer',
          text: '反冲装置移回中间，获得4点格挡',
        });
        applyMove(actor, actor.cell === 1 ? 1 : -1);
        if (!ended) gainBlock(actor, 4, '反冲装置');
      }
    }
    if (ended) break;

    // 回合末检查双方均空膛平局
    if (checkBothEmptyDraw()) break;
  }

  if (!ended) {
    ended = true;
    winner = 'player';
    isDraw = true;
    drawReason = 'both_empty';
    events.push({
      type: 'battle_end',
      round: currentRound,
      winner: 'player',
      isDraw: true,
      drawReason: 'both_empty',
      player: toView(player),
      opponent: toView(opponent),
    });
  }

  return {
    seed,
    winner,
    isDraw,
    drawReason,
    rounds: currentRound,
    playerFinalHp: player.hp,
    opponentFinalHp: opponent.hp,
    playerDamageDealt: player.damageDealt,
    opponentDamageDealt: opponent.damageDealt,
    events,
    postBattleRewards,
  };
}

export function getAccessoryName(id: string): string {
  return getAccessoryDef(id)?.name ?? id;
}
