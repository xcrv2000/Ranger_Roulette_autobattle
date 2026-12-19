export const GAME_VERSION = '2.1.0';
export const TARGET_WINS = 12;
export const MAX_LOSSES = 6;
export const MAX_ORDINARY_ACCESSORIES = 4;
export const MAX_RECURSION_DEPTH = 6;
export const FATIGUE_START_ROUND = 10;

export const ALL_TAGS = [
  '火力',
  '防护',
  '常驻',
  '续航',
  '前进',
  '后退',
  '游走',
  '走火',
  '补射',
  '控场',
  '爆发',
  '连发',
  '持续',
] as const;

export type BulletTag = (typeof ALL_TAGS)[number];

export type Rarity = 'basic' | 'white' | 'blue' | 'gold';
export type StarLevel = 1 | 2 | 3;
export type ActorSide = 'player' | 'opponent';

export type GunRelicId = 'gun_one' | 'gun_two' | 'gun_three' | 'gun_four' | 'gun_zero';

export interface CardDef {
  id: string;
  code: string;
  name: string;
  rarity: Rarity;
  /** True = 【常驻】不会自动消耗；False = 默认打出后本场消耗 */
  persistent: boolean;
  tags: BulletTag[];
  description: string;
  /** 仅可放入最后一个未锁定弹匣（如精确射击） */
  lastUnlockedWheelOnly?: boolean;
  /** 是否在常规邮筒卡池中可刷出 */
  collectible: boolean;
  /** 卡牌分组，便于图鉴与调试 */
  group: 'basic' | 'A' | 'B' | 'C' | 'D' | 'E' | 'token';
}

export interface AccessoryDef {
  id: string;
  name: string;
  description: string;
  archetype: string;
  icon?: string;
}

export interface GunRelicDef {
  id: GunRelicId;
  name: string;
  colorName: string;
  colorHex: string;
  badgeText: string;
  /** 在战斗结算顺序中插入的逻辑槽位（0~3），null 表示不解锁第4弹匣而是封印第1弹匣 */
  insertSlot: number | null;
  description: string;
}

export interface BulletInstance {
  uid: string;
  cardId: string;
  star: StarLevel;
}

export interface SnapshotBullet {
  cardId: string;
  star: StarLevel;
}

export interface SnapshotWheel {
  unlocked: boolean;
  bullets: SnapshotBullet[];
}

export interface BuildSnapshot {
  snapshotId?: string;
  version: string;
  playerId: string;
  nickname: string;
  day: number;
  wins: number;
  losses: number;
  maxHp: number;
  wheels: SnapshotWheel[];
  accessories: string[];
  gunRelic: GunRelicId | null;
  isBot?: boolean;
  createdAt?: string;
}

export type StatusId =
  | 'strength'
  | 'temp_strength'
  | 'sluggish'
  | 'halve_next_attack'
  | 'next_attack_double'
  | 'next_hit_zero'
  | 'reflect_next_hit'
  | 'intercept_move'
  | 'death_dance'
  | 'despair_dance'
  | 'heroic_charge'
  | 'suppression_lock'
  | 'infinite_roulette';

export interface ActorSnapshotView {
  hp: number;
  maxHp: number;
  block: number;
  cell: 1 | 2 | 3;
  hatLost: boolean;
  statuses: Partial<Record<StatusId, number>>;
}

export interface BattleRollSlotView {
  wheelIndex: number;
  cardId: string | null;
  star: StarLevel | null;
  emptyOrLocked: boolean;
}

export type BattleEvent =
  | {
      type: 'battle_start';
      playerName: string;
      opponentName: string;
      playerMaxHp: number;
      opponentMaxHp: number;
      player: ActorSnapshotView;
      opponent: ActorSnapshotView;
    }
  | {
      type: 'round_start';
      round: number;
      player: ActorSnapshotView;
      opponent: ActorSnapshotView;
    }
  | {
      type: 'fatigue';
      round: number;
      side: ActorSide;
      amount: number;
      reason: 'round_limit' | 'empty_magazines';
      player: ActorSnapshotView;
      opponent: ActorSnapshotView;
    }
  | {
      type: 'roll';
      round: number;
      playerRoll: BattleRollSlotView[];
      opponentRoll: BattleRollSlotView[];
    }
  | {
      type: 'triple_combo';
      round: number;
      side: ActorSide;
      cardId: string;
      star: StarLevel;
    }
  | {
      type: 'fire_bullet';
      round: number;
      slotOrder: number;
      wheelIndex: number;
      side: ActorSide;
      cardId: string;
      star: StarLevel;
      isExtra: boolean;
      extraReason?: string;
      barrageTriggered: boolean;
    }
  | {
      type: 'move';
      round: number;
      side: ActorSide;
      from: 1 | 2 | 3;
      to: 1 | 2 | 3;
      attemptedDelta: number;
      overflow: boolean;
      forcedByOpponent: boolean;
      player: ActorSnapshotView;
      opponent: ActorSnapshotView;
    }
  | {
      type: 'move_blocked';
      round: number;
      side: ActorSide;
      reason: 'sluggish';
      attemptedDelta: number;
      player: ActorSnapshotView;
      opponent: ActorSnapshotView;
    }
  | {
      type: 'damage';
      round: number;
      source: ActorSide;
      target: ActorSide;
      rawAmount: number;
      blockedAmount: number;
      hpLoss: number;
      pierceHalf?: boolean;
      preventedByFakeTarget?: boolean;
      label: string;
      player: ActorSnapshotView;
      opponent: ActorSnapshotView;
    }
  | {
      type: 'self_damage';
      round: number;
      side: ActorSide;
      amount: number;
      label: string;
      player: ActorSnapshotView;
      opponent: ActorSnapshotView;
    }
  | {
      type: 'block';
      round: number;
      side: ActorSide;
      amount: number;
      label: string;
      player: ActorSnapshotView;
      opponent: ActorSnapshotView;
    }
  | {
      type: 'heal';
      round: number;
      side: ActorSide;
      amount: number;
      label: string;
      player: ActorSnapshotView;
      opponent: ActorSnapshotView;
    }
  | {
      type: 'status';
      round: number;
      target: ActorSide;
      status: StatusId;
      delta: number;
      total: number;
      player: ActorSnapshotView;
      opponent: ActorSnapshotView;
    }
  | {
      type: 'consume';
      round: number;
      side: ActorSide;
      wheelIndex: number;
      cardId: string;
    }
  | {
      type: 'recycle';
      round: number;
      side: ActorSide;
      wheelIndex: number;
      cardId: string;
      sourceLabel: string;
    }
  | {
      type: 'reload_wheel';
      round: number;
      side: ActorSide;
      wheelIndex: number;
      restoredCount: number;
    }
  | {
      type: 'insert_dud';
      round: number;
      target: ActorSide;
      wheelIndex: number;
    }
  | {
      type: 'relic_trigger';
      round: number;
      side: ActorSide;
      relicId: string;
      text: string;
    }
  | {
      type: 'hat_lost';
      round: number;
      side: ActorSide;
    }
  | {
      type: 'battle_end';
      round: number;
      winner: ActorSide;
      isDraw: boolean;
      drawReason?: 'both_dead' | 'both_empty';
      player: ActorSnapshotView;
      opponent: ActorSnapshotView;
    };

export interface PostBattleRewards {
  extraMailBullets: number;
  guaranteedRareMail: boolean;
  forgeDiscount: number;
}

export interface BattleResult {
  seed: number;
  winner: ActorSide;
  isDraw: boolean;
  drawReason?: 'both_dead' | 'both_empty';
  rounds: number;
  playerFinalHp: number;
  opponentFinalHp: number;
  playerDamageDealt: number;
  opponentDamageDealt: number;
  events: BattleEvent[];
  postBattleRewards: PostBattleRewards;
}

export interface ForgeOffer {
  offerId: string;
  kind: 'ordinary' | 'gun_relic';
  itemId: string;
  baseBurnCost: number;
  claimed: boolean;
}

export interface LabState {
  mode: 'choose' | 'mailbox' | 'forge';
  mailBullets: Array<{ offerId: string; cardId: string; taken: boolean }>;
  forgeOffers: ForgeOffer[];
  inspirationPool: BulletTag[];
  selectedTags: BulletTag[];
  /** 当普通饰品已满4格且刚锻造出新饰品时，等待玩家选择顶替或丢弃 */
  pendingOrdinaryAccessory: string | null;
}

export interface RunBattleRecord {
  day: number;
  opponentName: string;
  opponentIsBot: boolean;
  winner: ActorSide;
  isDraw: boolean;
  rounds: number;
}

export interface RunState {
  runId: string;
  playerId: string;
  nickname: string;
  day: number;
  wins: number;
  losses: number;
  status: 'in_lab' | 'victory' | 'defeat';
  /** 单局全局初始种子，局内所有随机与战斗种子均由此派生 */
  globalSeed: number;
  rngSeed: number;
  wheels: Array<{
    index: number;
    unlocked: boolean;
    bullets: BulletInstance[];
  }>;
  accessories: string[];
  gunRelic: GunRelicId | null;
  /** 来自上回合已选的灵感标签，用于当前回合打开邮筒 */
  activeInspirationTags: BulletTag[];
  /** 来自上一战【补射】的局外一次性加成 */
  pendingPostBattleRewards: PostBattleRewards;
  lab: LabState;
  history: RunBattleRecord[];
  uidCounter: number;
}

export interface MatchRequestDto {
  snapshot: BuildSnapshot;
  /** 可选：来自单局全局种子派生的确定性战斗种子 */
  seed?: number;
}

export interface MatchResponseDto {
  matchId: string;
  opponentSnapshot: BuildSnapshot;
  battleResult: BattleResult;
  matchedFrom: 'exact_player' | 'same_wins_higher_hp' | 'bot_pool';
}

export function getMaxHpForDay(day: number): number {
  return 45 + Math.max(1, day) * 5;
}

export function scaleStarValue(base: number, star: StarLevel): number {
  if (star === 1) return base;
  if (star === 2) return Math.round(base * 1.5);
  return Math.round(base * 2.2);
}
