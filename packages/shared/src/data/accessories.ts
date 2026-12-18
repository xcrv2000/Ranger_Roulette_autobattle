import type { AccessoryDef, GunRelicDef, GunRelicId } from '../types.js';
import { GAME_TEXTS } from './gameTexts.js';

export const ORDINARY_ACCESSORIES: readonly AccessoryDef[] = [
  {
    id: 'bayonet',
    name: '刺刀',
    description: '移动到第3格（前线）时，对对手造成8点伤害。',
    archetype: '前压/舞步',
  },
  {
    id: 'croc_jacket',
    name: '鳄皮夹克',
    description: '每次受到攻击伤害时，伤害减少2点（最低为1）。',
    archetype: '通用防多段',
  },
  {
    id: 'recoil_stabilizer',
    name: '反冲装置',
    description: '回合结束时若位于边缘（1或3号格），移回2号格并获得4点格挡。',
    archetype: '舞步/中位',
  },
  {
    id: 'explosive_primer',
    name: '爆炸底火',
    description: '打出一次性子弹且双方距离 ≤ 2 时，额外造成4点伤害。',
    archetype: '贴脸重弹',
  },
  {
    id: 'misfire_frenzy',
    name: '走火入魔',
    description: '己方回合内因自身效果掉血时，随机打出本弹匣1枚未消耗子弹（每回合限2次）。',
    archetype: '走火连发',
  },
  {
    id: 'bullet_charm',
    name: '子弹护身符',
    description: '战斗第1回合，每个已解锁弹匣优先抽取首枚未消耗子弹（预装）。',
    archetype: '精准起手',
  },
  {
    id: 'twin_trigger',
    name: '双联扳机',
    description: '单回合摇出恰好2枚同名子弹时，该子弹额外发动一次。',
    archetype: '精简/升星',
  },
  {
    id: 'quick_loader',
    name: '快速装填带',
    description: '第3回合开始时，每个已解锁弹匣随机恢复1枚已消耗子弹。',
    archetype: '一次性/续航',
  },
  {
    id: 'barbed_boots',
    name: '铁丝网靴',
    description: '每当对手的移动尝试被【迟滞】抑制时，你获得2点【力量】。',
    archetype: '控场封锁',
  },
  {
    id: 'heavy_barrel',
    name: '重型枪管',
    description: '你打出的所有【常驻】子弹，伤害与格挡额外+2。',
    archetype: '常驻续航',
  },
  {
    id: 'black_powder_can',
    name: '黑火药罐',
    description: '战斗开始时获得3点【力量】，但第1回合开始时自伤4点HP。',
    archetype: '速攻爆发',
  },
  {
    id: 'veteran_goggles',
    name: '老兵护目镜',
    description: '每次触发【补射】时，回复4点HP（不超过上限）。',
    archetype: '补射反杀',
  },
  {
    id: 'spare_drum',
    name: '备用弹鼓',
    description: '回合开始时，你每有1枚已消耗的子弹，获得1点格挡。',
    archetype: '重弹消耗',
  },
  {
    id: 'oil_bottle',
    name: '润滑油瓶',
    description: '进入研发室时，「灵感」模块额外多刷新2个可选标签（共8选0~6）。',
    archetype: '研发定向',
  },
  {
    id: 'precision_mold',
    name: '精密模具',
    description: '打开邮筒时，额外多刷新1枚子弹（共7枚任拿）。',
    archetype: '研发产能',
  },
  {
    id: 'croissant',
    name: '可颂',
    description: '战斗开始时最大HP+6并回复6点HP。没有玄学效果，但真的很好吃。',
    archetype: '彩蛋通用',
    icon: '/assets/images/croissant.png',
  },
] as const;

export const GUN_RELICS: readonly GunRelicDef[] = [
  {
    id: 'gun_one',
    name: '壹之枪',
    colorName: '黑化',
    colorHex: '#18181b',
    badgeText: '壹·黑',
    insertSlot: 0,
    description: '解锁弹匣4并放在第1个位置。该弹匣里的子弹必定消耗（失去常驻效果），但伤害和格挡提高45%。',
  },
  {
    id: 'gun_two',
    name: '贰之枪',
    colorName: '白化',
    colorHex: '#e2e8f0',
    badgeText: '贰·白',
    insertSlot: 1,
    description: '解锁弹匣4并放在第2个位置。该弹匣里的子弹发动前额外触发一次游走1。',
  },
  {
    id: 'gun_three',
    name: '叁之枪',
    colorName: '黄化',
    colorHex: '#f59e0b',
    badgeText: '叁·黄',
    insertSlot: 2,
    description: '解锁弹匣4并放在第3个位置。该弹匣里的子弹触发补射时额外造成8点伤害，但打开邮筒时少刷新1枚子弹。',
  },
  {
    id: 'gun_four',
    name: '肆之枪',
    colorName: '红化',
    colorHex: '#dc2626',
    badgeText: '肆·红',
    insertSlot: 3,
    description: '解锁弹匣4并放在第4个位置。该弹匣里的子弹发动时会自伤3点生命，并随机再打出一枚本回合已打出的其它子弹。',
  },
  {
    id: 'gun_zero',
    name: '零之枪',
    colorName: '超频封印',
    colorHex: '#7c3aed',
    badgeText: '零·封',
    insertSlot: null,
    description: '封印弹匣1，其余2个活跃弹匣里的所有子弹每回合发动两次（只消耗1次）。',
  },
] as const;

export const ORDINARY_ACCESSORY_MAP: Record<string, AccessoryDef> = Object.fromEntries(
  ORDINARY_ACCESSORIES.map((a) => [a.id, a]),
);

export const GUN_RELIC_MAP: Record<GunRelicId, GunRelicDef> = Object.fromEntries(
  GUN_RELICS.map((g) => [g.id, g]),
) as Record<GunRelicId, GunRelicDef>;

export function getAccessoryDef(id: string): AccessoryDef | undefined {
  return ORDINARY_ACCESSORY_MAP[id];
}

export function getGunRelicDef(id: GunRelicId | null | undefined): GunRelicDef | undefined {
  if (!id) return undefined;
  return GUN_RELIC_MAP[id];
}

export function syncAccessoriesFromGameTexts(): void {
  for (const acc of ORDINARY_ACCESSORIES) {
    const override = GAME_TEXTS.accessories[acc.id];
    if (override) {
      acc.name = override.name;
      acc.description = override.description;
      acc.archetype = override.archetype;
    }
  }
  for (const gun of GUN_RELICS) {
    const override = GAME_TEXTS.gunRelics[gun.id];
    if (override) {
      gun.name = override.name;
      gun.badgeText = override.badgeText;
      gun.description = override.description;
    }
  }
}

syncAccessoriesFromGameTexts();
