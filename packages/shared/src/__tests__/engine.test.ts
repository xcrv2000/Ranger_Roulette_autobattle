import { describe, expect, it } from 'vitest';
import {
  ALL_TAGS,
  CARDS,
  COLLECTIBLE_CARDS,
  GAME_VERSION,
  GUN_RELICS,
  ORDINARY_ACCESSORIES,
  applyBattleResultToRun,
  buildSnapshotFromRun,
  computeCardInspirationWeight,
  createNewRun,
  deriveNextBattleSeed,
  enterForge,
  forgeOffer,
  getCardDef,
  getDisplayWheelOrder,
  getMergeableGroupsInWheel,
  getScaledCardDescription,
  manualMergeInWheel,
  moveBullet,
  openMailbox,
  pickBotSnapshot,
  resolvePendingAccessory,
  simulateBattle,
  takeMailBullet,
  toggleInspirationTag,
  validateBuildSnapshot,
  type BuildSnapshot,
} from '../index.js';

function makeSnapshot(overrides: Partial<BuildSnapshot> = {}): BuildSnapshot {
  return {
    version: GAME_VERSION,
    playerId: 'p_test',
    nickname: '测试枪手',
    day: 1,
    wins: 0,
    losses: 0,
    maxHp: 50,
    wheels: [
      { unlocked: true, bullets: [{ cardId: 'attack', star: 1 }] },
      { unlocked: true, bullets: [{ cardId: 'attack', star: 1 }] },
      { unlocked: true, bullets: [{ cardId: 'defend', star: 1 }] },
      { unlocked: false, bullets: [] },
    ],
    accessories: [],
    gunRelic: null,
    ...overrides,
  };
}

describe('Catalog Integrity', () => {
  it('has 55 collectible cards, 2 basic cards, 1 dud, 13 tags (including 续航), 16 ordinary relics and 5 gun relics', () => {
    expect(COLLECTIBLE_CARDS.length).toBe(55);
    expect(CARDS.length).toBe(58);
    expect(ALL_TAGS.length).toBe(13);
    expect(ALL_TAGS).toContain('续航');
    expect(ORDINARY_ACCESSORIES.length).toBe(16);
    expect(GUN_RELICS.length).toBe(5);

    const tagCounts = new Map<string, number>();
    for (const c of COLLECTIBLE_CARDS) {
      expect(c.tags.length).toBeGreaterThanOrEqual(1);
      for (const t of c.tags) {
        expect(ALL_TAGS).toContain(t);
        tagCounts.set(t, (tagCounts.get(t) ?? 0) + 1);
      }
    }
    for (const tag of ALL_TAGS) {
      expect(tagCounts.get(tag) ?? 0).toBeGreaterThanOrEqual(4);
    }

    // 80% 及以上的可收集子弹应为非常驻（默认消耗）
    const nonPersistentCollectibles = COLLECTIBLE_CARDS.filter((c) => !c.persistent).length;
    expect(nonPersistentCollectibles / COLLECTIBLE_CARDS.length).toBeGreaterThanOrEqual(0.8);
  });
});

describe('Deterministic Battle Engine', () => {
  it('produces identical results for identical seed', () => {
    const p = pickBotSnapshot(5, 3, 101);
    const o = pickBotSnapshot(5, 3, 202);
    const r1 = simulateBattle(p, o, 999123);
    const r2 = simulateBattle(p, o, 999123);
    expect(r1).toEqual(r2);
  });

  it('always resolves player slot k before opponent slot k regardless of cell', () => {
    // Player retreats to cell 1, opponent advances to cell 3; round 2 player still fires slot 0 first!
    const p = makeSnapshot({
      wheels: [
        { unlocked: true, bullets: [{ cardId: 'defend', star: 1 }] },
        { unlocked: true, bullets: [{ cardId: 'defend', star: 1 }] },
        { unlocked: true, bullets: [{ cardId: 'attack', star: 1 }] },
        { unlocked: false, bullets: [] },
      ],
    });
    const o = makeSnapshot({
      playerId: 'o_test',
      wheels: [
        { unlocked: true, bullets: [{ cardId: 'attack', star: 1 }] },
        { unlocked: true, bullets: [{ cardId: 'attack', star: 1 }] },
        { unlocked: true, bullets: [{ cardId: 'defend', star: 1 }] },
        { unlocked: false, bullets: [] },
      ],
    });
    const res = simulateBattle(p, o, 42);
    const r2Fires = res.events.filter(
      (e) => e.type === 'fire_bullet' && e.round === 2 && !e.isExtra,
    );
    expect(r2Fires.length).toBeGreaterThanOrEqual(2);
    if (r2Fires[0].type === 'fire_bullet' && r2Fires[1].type === 'fire_bullet') {
      expect(r2Fires[0].side).toBe('player');
      expect(r2Fires[0].slotOrder).toBe(0);
      expect(r2Fires[1].side).toBe('opponent');
      expect(r2Fires[1].slotOrder).toBe(0);
    }
  });

  it('consumes non-persistent bullets by default and ends in draw (player win) when both sides run empty', () => {
    // Both have 1 single-use bullet (屏息 = 16 block, consumes after 1 round) -> after round 1 both empty & alive -> draw -> player wins!
    const p = makeSnapshot({
      wheels: [
        { unlocked: true, bullets: [{ cardId: 'gunslinger_32', star: 1 }] },
        { unlocked: true, bullets: [] },
        { unlocked: true, bullets: [] },
        { unlocked: false, bullets: [] },
      ],
    });
    const o = makeSnapshot({
      playerId: 'o_empty',
      wheels: [
        { unlocked: true, bullets: [{ cardId: 'gunslinger_32', star: 1 }] },
        { unlocked: true, bullets: [] },
        { unlocked: true, bullets: [] },
        { unlocked: false, bullets: [] },
      ],
    });
    const res = simulateBattle(p, o, 7);
    expect(res.isDraw).toBe(true);
    expect(res.drawReason).toBe('both_empty');
    expect(res.winner).toBe('player');
    expect(res.rounds).toBe(1);
  });

  it('triggers individual early fatigue when only one player runs out of bullets', () => {
    const emptyPlayer = makeSnapshot({
      maxHp: 30,
      wheels: [
        { unlocked: true, bullets: [] },
        { unlocked: true, bullets: [] },
        { unlocked: true, bullets: [] },
        { unlocked: false, bullets: [] },
      ],
    });
    const persistentOpp = makeSnapshot({
      playerId: 'o_persist',
      maxHp: 30,
      wheels: [
        { unlocked: true, bullets: [{ cardId: 'defend', star: 1 }] },
        { unlocked: true, bullets: [] },
        { unlocked: true, bullets: [] },
        { unlocked: false, bullets: [] },
      ],
    });
    const res = simulateBattle(emptyPlayer, persistentOpp, 123);
    const pFatigues = res.events.filter((e) => e.type === 'fatigue' && e.side === 'player');
    const oFatigues = res.events.filter((e) => e.type === 'fatigue' && e.side === 'opponent');
    expect(pFatigues.length).toBeGreaterThan(0);
    expect(oFatigues.length).toBe(0);
    expect(res.winner).toBe('opponent');
  });

  it('suppresses opponent movement via 【迟滞】 and triggers 压制封锁 + 铁丝网靴', () => {
    const p = makeSnapshot({
      accessories: ['barbed_boots'],
      wheels: [
        { unlocked: true, bullets: [{ cardId: 'pvp_08', star: 1 }] }, // 压制封锁
        { unlocked: true, bullets: [{ cardId: 'pvp_01', star: 1 }] }, // 绊索弹 -> 迟滞
        { unlocked: true, bullets: [{ cardId: 'defend', star: 1 }] },
        { unlocked: false, bullets: [] },
      ],
    });
    const o = makeSnapshot({
      playerId: 'o_mover',
      wheels: [
        { unlocked: true, bullets: [{ cardId: 'defend', star: 1 }] },
        { unlocked: true, bullets: [{ cardId: 'attack', star: 1 }] }, // tries to move forward -> blocked!
        { unlocked: true, bullets: [{ cardId: 'attack', star: 1 }] },
        { unlocked: false, bullets: [] },
      ],
    });
    const res = simulateBattle(p, o, 55);
    const blocked = res.events.filter((e) => e.type === 'move_blocked' && e.side === 'opponent');
    const boots = res.events.filter((e) => e.type === 'relic_trigger' && e.relicId === 'barbed_boots');
    expect(blocked.length).toBeGreaterThan(0);
    expect(boots.length).toBeGreaterThan(0);
  });

  it('gunslinger_20 (滑铲) scales with actual forward cells moved and is countered by 【迟滞】', () => {
    // 对手首槽绊索弹施加迟滞，己方次槽滑铲（从2号格尝试前进2被迟滞拦截 -> 本回合实际前进0格 -> 0伤）
    const p = makeSnapshot({
      maxHp: 60,
      wheels: [
        { unlocked: true, bullets: [{ cardId: 'gunslinger_32', star: 1 }] }, // 屏息（不移动）
        { unlocked: true, bullets: [{ cardId: 'gunslinger_20', star: 1 }] }, // 滑铲 -> 被迟滞挡住 -> 0伤
        { unlocked: true, bullets: [] },
        { unlocked: false, bullets: [] },
      ],
    });
    const o = makeSnapshot({
      playerId: 'o_sluggish',
      maxHp: 60,
      wheels: [
        { unlocked: true, bullets: [{ cardId: 'pvp_01', star: 1 }] }, // 绊索弹 -> 给己方上1层迟滞
        { unlocked: true, bullets: [{ cardId: 'defend', star: 1 }] },
        { unlocked: true, bullets: [] },
        { unlocked: false, bullets: [] },
      ],
    });
    const res = simulateBattle(p, o, 77);
    const slideDmgs = res.events.filter(
      (e) => e.type === 'damage' && e.round === 1 && e.target === 'opponent' && e.label === '滑铲',
    );
    expect(slideDmgs.length).toBe(0);
  });

  it('gun_zero fires twice per active wheel, keeps sealed magazine 1 on far left, and lets opponent slot 1 fire before player slot 2', () => {
    const p = makeSnapshot({
      day: 4,
      maxHp: 65,
      gunRelic: 'gun_zero',
      wheels: [
        { unlocked: false, bullets: [{ cardId: 'attack', star: 1 }] }, // sealed on far left (slot 0)
        { unlocked: true, bullets: [{ cardId: 'gunslinger_16', star: 1 }] }, // 黄色子弹 17 dmg x2 = 34 (slot 1)
        { unlocked: true, bullets: [] },
        { unlocked: false, bullets: [] },
      ],
    });
    const o = makeSnapshot({
      playerId: 'o_dummy',
      day: 4,
      maxHp: 65,
      wheels: [
        { unlocked: true, bullets: [{ cardId: 'defend', star: 1 }] }, // opponent slot 0 -> must fire FIRST!
        { unlocked: true, bullets: [] },
        { unlocked: true, bullets: [] },
        { unlocked: false, bullets: [] },
      ],
    });
    // 展示顺序：零之枪封印弹匣1时，弹匣1必须留在最左侧 [0, 1, 2, 3]
    expect(
      getDisplayWheelOrder({
        gunRelic: 'gun_zero',
        wheels: p.wheels.map((w, idx) => ({ index: idx, unlocked: w.unlocked, bullets: [] })),
      }),
    ).toEqual([0, 1, 2, 3]);

    const res = simulateBattle(p, o, 88);
    const r1AllFires = res.events.filter((e) => e.type === 'fire_bullet' && e.round === 1);
    const r1PlayerFires = r1AllFires.filter((e) => e.type === 'fire_bullet' && e.side === 'player');
    const r1PlayerConsumes = res.events.filter(
      (e) => e.type === 'consume' && e.round === 1 && e.side === 'player',
    );
    expect(r1AllFires.length).toBe(3);
    // 对手弹匣1（slot 0）必须先于我方弹匣2（slot 1）开枪！
    if (r1AllFires[0].type === 'fire_bullet' && r1AllFires[1].type === 'fire_bullet') {
      expect(r1AllFires[0].side).toBe('opponent');
      expect(r1AllFires[0].slotOrder).toBe(0);
      expect(r1AllFires[1].side).toBe('player');
      expect(r1AllFires[1].slotOrder).toBe(1);
    }
    expect(r1PlayerFires.length).toBe(2);
    expect(r1PlayerConsumes.length).toBe(1);
    // 对手弹匣1的防御(+5格挡)先于我方弹匣2(17×2=34)生效，因此实际造成 34 - 5 = 29 点生命伤害
    expect(res.playerDamageDealt).toBe(29);
  });

  it('survives 100 simulated bot battles across days 1-14 without errors or infinite loops', () => {
    for (let i = 0; i < 100; i++) {
      const day = (i % 14) + 1;
      const p = pickBotSnapshot(day, Math.min(11, day - 1), 1000 + i);
      const o = pickBotSnapshot(day, Math.min(11, day - 1), 2000 + i);
      expect(validateBuildSnapshot(p).valid).toBe(true);
      const res = simulateBattle(p, o, 3000 + i);
      expect(res.rounds).toBeGreaterThanOrEqual(1);
      expect(res.rounds).toBeLessThanOrEqual(40);
      expect(res.events.at(-1)?.type).toBe('battle_end');
    }
  });
});

describe('Arknights-Style Bullet Lab Engine', () => {
  it('enforces choose-before-roll mutual exclusion between mailbox and forge, and locks forge on Day 1', () => {
    const run = createNewRun('player_1', '西部客', 12345);
    expect(run.lab.mode).toBe('choose');
    expect(run.lab.inspirationPool.length).toBe(6);

    // Day 1 forge is locked as anti-mistake guard
    expect(enterForge(run).ok).toBe(false);

    const mailRes = openMailbox(run);
    expect(mailRes.ok).toBe(true);
    expect(run.lab.mode).toBe('mailbox');
    expect(run.lab.mailBullets.length).toBe(6);

    // Cannot enter forge after opening mailbox even on Day 2+
    run.day = 2;
    const forgeRes = enterForge(run);
    expect(forgeRes.ok).toBe(false);
  });

  it('does NOT auto-merge and requires explicit manualMergeInWheel inside the same wheel', () => {
    const run = createNewRun('player_2', '合成客', 777);
    // 初始弹匣配置：弹匣1(1攻3防)、弹匣2(2攻2防)、弹匣3(3攻1防)，且总是先攻击后防御
    expect(run.wheels[0].bullets.map((b) => b.cardId)).toEqual(['attack', 'defend', 'defend', 'defend']);
    expect(run.wheels[1].bullets.map((b) => b.cardId)).toEqual(['attack', 'attack', 'defend', 'defend']);
    expect(run.wheels[2].bullets.map((b) => b.cardId)).toEqual(['attack', 'attack', 'attack', 'defend']);
    expect(getMergeableGroupsInWheel(run, 0)).toEqual([{ cardId: 'defend', star: 1, count: 3 }]);
    expect(getMergeableGroupsInWheel(run, 2)).toEqual([{ cardId: 'attack', star: 1, count: 3 }]);

    // Clear wheels and test moving 3 identical cards into wheel 2
    run.wheels.forEach((w) => (w.bullets = []));
    run.wheels[0].bullets.push({ uid: 'u1', cardId: 'gunslinger_16', star: 1 });
    run.wheels[1].bullets.push({ uid: 'u2', cardId: 'gunslinger_16', star: 1 });
    run.wheels[2].bullets.push({ uid: 'u3', cardId: 'gunslinger_16', star: 1 });

    // Moving u1 & u2 into wheel 2 does NOT auto-merge
    moveBullet(run, 'u1', 2);
    const moveRes = moveBullet(run, 'u2', 2);
    expect(moveRes.ok).toBe(true);
    expect(run.wheels[2].bullets.length).toBe(3);

    // Manual merge triggers in-place merge
    const mergeRes = manualMergeInWheel(run, 2, 'gunslinger_16', 1);
    expect(mergeRes.ok).toBe(true);
    expect(mergeRes.merged).toEqual({ cardId: 'gunslinger_16', newStar: 2 });
    expect(run.wheels[2].bullets.length).toBe(1);
    expect(run.wheels[2].bullets[0].star).toBe(2);
  });

  it('derives deterministic battle seeds from the single global run seed', () => {
    const r1 = createNewRun('p_seed', 'A', 424242);
    const r2 = createNewRun('p_seed', 'A', 424242);
    expect(r1.globalSeed).toBe(424242);
    expect(deriveNextBattleSeed(r1)).toBe(deriveNextBattleSeed(r2));
    expect(deriveNextBattleSeed(r1)).toBe(deriveNextBattleSeed(r2));
  });

  it('spawns gun relic in forge slot 0 starting Day 4 (cost 7), allows emptying wheels, and handles full ordinary slots', () => {
    const run = createNewRun('player_3', '锻造师', 4567);
    run.day = 4;
    // Start with 12 bullets total
    expect(enterForge(run).ok).toBe(true);
    expect(run.lab.forgeOffers.length).toBe(4);
    expect(run.lab.forgeOffers[0].kind).toBe('gun_relic');
    expect(run.lab.forgeOffers[0].baseBurnCost).toBe(7);
    expect(run.lab.forgeOffers[1].kind).toBe('ordinary');
    expect(run.lab.forgeOffers[1].baseBurnCost).toBe(3);

    const allUids = run.wheels.flatMap((w) => w.bullets.map((b) => b.uid));
    // Reject wrong count (e.g. 6 instead of 7)
    expect(forgeOffer(run, run.lab.forgeOffers[0].offerId, allUids.slice(0, 6)).ok).toBe(false);
    // Succeed with exact 7 bullets -> unlocks 4th wheel (or seals 1st for gun_zero)
    const gunRes = forgeOffer(run, run.lab.forgeOffers[0].offerId, allUids.slice(0, 7));
    expect(gunRes.ok).toBe(true);
    expect(run.gunRelic).not.toBeNull();

    // Fill 4 ordinary slots to test replace-or-discard
    run.accessories = ['bayonet', 'croc_jacket', 'recoil_stabilizer', 'croissant'];
    const remUids = run.wheels.flatMap((w) => w.bullets.map((b) => b.uid));
    const ordRes = forgeOffer(run, run.lab.forgeOffers[1].offerId, remUids.slice(0, 3));
    expect(ordRes.ok).toBe(true);
    expect(ordRes.needsReplaceChoice).toBe(true);
    expect(run.lab.pendingOrdinaryAccessory).toBe(run.lab.forgeOffers[1].itemId);

    // Discard immediately (pure 3-card burn!)
    expect(resolvePendingAccessory(run, { type: 'discard' }).ok).toBe(true);
    expect(run.lab.pendingOrdinaryAccessory).toBeNull();
    expect(run.accessories).toEqual(['bayonet', 'croc_jacket', 'recoil_stabilizer', 'croissant']);
  });

  it('weights inspiration tags heavily when matching multiple selected tags', () => {
    const misfireChain = COLLECTIBLE_CARDS.find((c) => c.id === 'gunslinger_12')!; // 走火/游走/火力/连发
    const shieldOnly = COLLECTIBLE_CARDS.find((c) => c.id === 'gunslinger_32')!; // 防护
    const wMatch = computeCardInspirationWeight(misfireChain, 5, ['走火', '连发']);
    const wMiss = computeCardInspirationWeight(shieldOnly, 5, ['走火', '连发']);
    expect(wMatch).toBeGreaterThan(wMiss * 15);
  });

  it('persists selected inspiration tags into next day after battle', () => {
    const run = createNewRun('player_4', '测试员', 8888);
    const chosenTag = run.lab.inspirationPool[0];
    toggleInspirationTag(run, chosenTag);
    expect(run.lab.selectedTags).toEqual([chosenTag]);

    const snap = buildSnapshotFromRun(run);
    const bot = pickBotSnapshot(1, 0, 99);
    const battle = simulateBattle(snap, bot, 123);
    applyBattleResultToRun(run, bot, battle);

    expect(run.day).toBe(2);
    expect(run.activeInspirationTags).toEqual([chosenTag]);
    expect(run.lab.mode).toBe('choose');
    expect(run.lab.selectedTags).toEqual([]);
  });

  it('can take mail bullets into locked 4th wheel warehouse', () => {
    const run = createNewRun('player_5', '囤弹客', 9001);
    openMailbox(run);
    const firstOffer = run.lab.mailBullets[0];
    const res = takeMailBullet(run, firstOffer.offerId, 3);
    expect(res.ok).toBe(true);
    expect(run.wheels[3].bullets.length).toBe(1);
  });

  it('supports reordering bullets up and down within the same wheel and inserting at a specific index', () => {
    const run = createNewRun('player_6', '护身符客', 9002);
    // 弹匣1初始为 [attack, defend, defend, defend]
    const [b0, b1, b2, b3] = run.wheels[0].bullets.map((b) => b.uid);

    // 把末位子弹拖到弹匣1首位（适配子弹护身符第1回合预装）
    expect(moveBullet(run, b3, 0, 0).ok).toBe(true);
    expect(run.wheels[0].bullets.map((b) => b.uid)).toEqual([b3, b0, b1, b2]);

    // 把首位子弹向下拖到第2位之后（targetIndex = 3 -> 移至索引2）
    expect(moveBullet(run, b3, 0, 3).ok).toBe(true);
    expect(run.wheels[0].bullets.map((b) => b.uid)).toEqual([b0, b1, b3, b2]);

    // 跨弹匣拖入到指定位置（插入到弹匣2首位）
    const w1FirstBefore = run.wheels[1].bullets[0].uid;
    expect(moveBullet(run, b3, 1, 0).ok).toBe(true);
    expect(run.wheels[1].bullets[0].uid).toBe(b3);
    expect(run.wheels[1].bullets[1].uid).toBe(w1FirstBefore);
  });

  it('scales card description numbers accurately for 2★ and 3★ without altering non-scaling numbers', () => {
    // 普通攻击：前进1格不变，6点伤害 -> 9 / 13
    const atk = getCardDef('attack')!;
    expect(getScaledCardDescription(atk, 2)).toBe('前进1格，造成9点伤害。');
    expect(getScaledCardDescription(atk, 3)).toBe('前进1格，造成13点伤害。');

    // 走火-过量装药：游走1格、失去3点生命、距离 ≤ 2 不变；14/7点伤害 -> 21/11
    const overcharge = getCardDef('gunslinger_07')!;
    expect(getScaledCardDescription(overcharge, 2)).toBe(
      '游走1格，失去3点生命，造成21点伤害。若双方距离 ≤ 2，额外造成11点伤害。',
    );

    // 滑铲：前进2格不变，× 5 -> × 8 / × 11
    const slide = getCardDef('gunslinger_20')!;
    expect(getScaledCardDescription(slide, 2)).toBe('前进2格，造成本回合前进格数 × 8 点伤害。');
    expect(getScaledCardDescription(slide, 3)).toBe('前进2格，造成本回合前进格数 × 11 点伤害。');

    // 蓄势射击：倍率随星级变化
    const brace = getCardDef('gunslinger_05')!;
    expect(getScaledCardDescription(brace, 2)).toContain('1.5倍');
    expect(getScaledCardDescription(brace, 3)).toContain('2.2倍');

    // 压制封锁 & 无限轮盘：按层数线性倍增
    const lock = getCardDef('pvp_08')!;
    expect(getScaledCardDescription(lock, 2)).toContain('获得8点格挡');
    expect(getScaledCardDescription(lock, 2)).toContain('造成12点伤害');
    const inf = getCardDef('ext_10')!;
    expect(getScaledCardDescription(inf, 3)).toContain('获得6点【力量】');
  });
});
