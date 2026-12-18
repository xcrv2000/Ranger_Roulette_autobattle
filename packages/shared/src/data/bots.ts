import { SeededRng } from '../rng.js';
import {
  GAME_VERSION,
  getMaxHpForDay,
  type BuildSnapshot,
  type GunRelicId,
  type SnapshotBullet,
  type StarLevel,
} from '../types.js';

interface BotTemplate {
  id: string;
  nickname: string;
  minDay: number;
  maxDay: number;
  wheels: Array<Array<[string, StarLevel?]>>;
  accessories: string[];
  gunRelic: GunRelicId | null;
}

const b = (cardId: string, star: StarLevel = 1): SnapshotBullet => ({ cardId, star });

const BOT_TEMPLATES: readonly BotTemplate[] = [
  // ================= Day 1~3 早期过渡 =================
  {
    id: 'bot_d1_rookie',
    nickname: '荒野菜鸟',
    minDay: 1,
    maxDay: 2,
    wheels: [
      [['attack'], ['attack'], ['gunslinger_02'], ['defend']],
      [['attack'], ['gunslinger_18'], ['defend'], ['defend']],
      [['gunslinger_27'], ['defend'], ['defend'], ['gunslinger_16']],
      [],
    ],
    accessories: [],
    gunRelic: null,
  },
  {
    id: 'bot_d1_tripwire',
    nickname: '绊索猎手',
    minDay: 1,
    maxDay: 3,
    wheels: [
      [['pvp_01'], ['attack'], ['gunslinger_02'], ['defend']],
      [['pvp_02'], ['gunslinger_18'], ['defend'], ['ext_02']],
      [['gunslinger_35'], ['pvp_01'], ['defend'], ['gunslinger_17']],
      [],
    ],
    accessories: [],
    gunRelic: null,
  },
  {
    id: 'bot_d2_misfire',
    nickname: '爆膛新手',
    minDay: 2,
    maxDay: 4,
    wheels: [
      [['ext_03'], ['gunslinger_07'], ['attack'], ['defend']],
      [['gunslinger_09'], ['gunslinger_06'], ['defend'], ['gunslinger_31']],
      [['gunslinger_08'], ['gunslinger_12'], ['defend'], ['gunslinger_27']],
      [],
    ],
    accessories: ['croissant'],
    gunRelic: null,
  },
  {
    id: 'bot_d3_shield',
    nickname: '铁盾快枪',
    minDay: 2,
    maxDay: 4,
    wheels: [
      [['gunslinger_32'], ['gunslinger_35'], ['ext_02'], ['defend']],
      [['gunslinger_28'], ['gunslinger_30'], ['gunslinger_18']],
      [['gunslinger_05'], ['gunslinger_27'], ['defend']],
      [],
    ],
    accessories: ['croc_jacket'],
    gunRelic: null,
  },

  // ================= Day 4~8 中期成型 =================
  {
    id: 'bot_d5_charge',
    nickname: '冲锋牛仔',
    minDay: 4,
    maxDay: 8,
    wheels: [
      [['gunslinger_21'], ['gunslinger_02', 2], ['gunslinger_03']],
      [['gunslinger_20', 2], ['gunslinger_01'], ['gunslinger_22']],
      [['gunslinger_16', 2], ['gunslinger_17', 2], ['ext_04']],
      [['gunslinger_02'], ['ext_02']],
    ],
    accessories: ['bayonet', 'heavy_barrel'],
    gunRelic: 'gun_two',
  },
  {
    id: 'bot_d5_control',
    nickname: '沙暴封锁者',
    minDay: 4,
    maxDay: 9,
    wheels: [
      [['pvp_01', 2], ['pvp_02', 2], ['ext_05']],
      [['pvp_04'], ['pvp_05'], ['pvp_07']],
      [['pvp_03', 2], ['gunslinger_34'], ['pvp_01']],
      [],
    ],
    accessories: ['barbed_boots', 'croc_jacket'],
    gunRelic: null,
  },
  {
    id: 'bot_d6_sniper',
    nickname: '精确暗杀者',
    minDay: 5,
    maxDay: 9,
    wheels: [
      [['gunslinger_33', 2], ['gunslinger_32'], ['gunslinger_35']],
      [['gunslinger_27', 2], ['gunslinger_36'], ['gunslinger_30']],
      [['gunslinger_04', 2], ['ext_07', 2], ['gunslinger_04']],
      [],
    ],
    accessories: ['bullet_charm', 'spare_drum'],
    gunRelic: null,
  },
  {
    id: 'bot_d6_misfire_mid',
    nickname: '私改弹匣客',
    minDay: 5,
    maxDay: 9,
    wheels: [
      [['ext_03', 2], ['gunslinger_07'], ['gunslinger_09'], ['gunslinger_12']],
      [['gunslinger_11'], ['gunslinger_10', 2], ['gunslinger_08'], ['ext_09']],
      [['gunslinger_13'], ['gunslinger_14', 2], ['gunslinger_29']],
      [['ext_03'], ['gunslinger_09']],
    ],
    accessories: ['misfire_frenzy', 'quick_loader'],
    gunRelic: 'gun_four',
  },

  // ================= Day 9~17 后期大成 =================
  {
    id: 'bot_d10_zero_burst',
    nickname: '零之超频者',
    minDay: 9,
    maxDay: 17,
    wheels: [
      [],
      [['gunslinger_33', 2], ['gunslinger_21', 2], ['gunslinger_03', 2]],
      [['gunslinger_04', 2], ['gunslinger_15', 2], ['ext_06', 2], ['gunslinger_17', 2]],
      [],
    ],
    accessories: ['bullet_charm', 'heavy_barrel', 'explosive_primer', 'black_powder_can'],
    gunRelic: 'gun_zero',
  },
  {
    id: 'bot_d10_lockdown_lord',
    nickname: '铁幕枪圣',
    minDay: 9,
    maxDay: 17,
    wheels: [
      [['pvp_08', 2], ['pvp_01', 2], ['pvp_02', 2]],
      [['pvp_04', 2], ['pvp_05', 2], ['pvp_07', 2]],
      [['pvp_03', 3], ['pvp_06', 2], ['ext_05', 2]],
      [['pvp_01', 2], ['pvp_03', 2]],
    ],
    accessories: ['barbed_boots', 'croc_jacket', 'spare_drum', 'recoil_stabilizer'],
    gunRelic: 'gun_one',
  },
  {
    id: 'bot_d11_dance_master',
    nickname: '死舞枪王',
    minDay: 9,
    maxDay: 17,
    wheels: [
      [['gunslinger_19', 2], ['gunslinger_37', 2], ['gunslinger_21', 2]],
      [['gunslinger_02', 3], ['gunslinger_03', 2], ['gunslinger_28', 2]],
      [['gunslinger_20', 2], ['gunslinger_15', 2], ['gunslinger_01', 2]],
      [['gunslinger_06', 2], ['gunslinger_31', 2]],
    ],
    accessories: ['bayonet', 'recoil_stabilizer', 'heavy_barrel', 'veteran_goggles'],
    gunRelic: 'gun_two',
  },
  {
    id: 'bot_d12_endless_wheel',
    nickname: '无限轮盘使',
    minDay: 10,
    maxDay: 17,
    wheels: [
      [['ext_10', 2], ['gunslinger_09', 2], ['gunslinger_12', 2], ['ext_09', 2]],
      [['gunslinger_11', 2], ['gunslinger_13', 2], ['ext_03', 3]],
      [['gunslinger_14', 2], ['gunslinger_29', 2], ['ext_08', 2]],
      [['gunslinger_07', 2], ['gunslinger_15', 2]],
    ],
    accessories: ['misfire_frenzy', 'quick_loader', 'spare_drum', 'croissant'],
    gunRelic: 'gun_four',
  },
];

export function pickBotSnapshot(day: number, wins: number, seed: number): BuildSnapshot {
  const rng = new SeededRng(seed);
  const matching = BOT_TEMPLATES.filter((t) => day >= t.minDay && day <= t.maxDay);
  const pool = matching.length > 0 ? matching : BOT_TEMPLATES;
  const tpl = rng.pick(pool)!;

  // 在后期高胜场略微提升一两发子弹星级以平滑难度曲线
  const lateBoost = day >= 13 && wins >= 9;

  return {
    snapshotId: `${tpl.id}_d${day}`,
    version: GAME_VERSION,
    playerId: tpl.id,
    nickname: tpl.nickname,
    day,
    wins: Math.min(11, Math.max(0, wins)),
    losses: Math.max(0, Math.min(5, day - 1 - wins)),
    maxHp: getMaxHpForDay(day),
    wheels: [0, 1, 2, 3].map((wi) => {
      let unlocked = wi < 3;
      if (tpl.gunRelic === 'gun_zero') {
        unlocked = wi === 1 || wi === 2;
      } else if (tpl.gunRelic !== null) {
        unlocked = true;
      }
      const list = tpl.wheels[wi] ?? [];
      return {
        unlocked,
        bullets: list.map(([cardId, star = 1], idx) => {
          const finalStar =
            lateBoost && idx === 0 && star < 3 ? ((star + 1) as StarLevel) : star;
          return b(cardId, finalStar);
        }),
      };
    }),
    accessories: [...tpl.accessories],
    gunRelic: tpl.gunRelic,
    isBot: true,
  };
}
