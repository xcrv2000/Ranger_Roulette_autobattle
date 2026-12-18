export interface AtlasEntry {
  sheet: string;
  col: number;
  row: number;
  cols: number;
  rows: number;
}

const S1 = '/assets/icons/bullets_1.jpg?v=2';
const S2 = '/assets/icons/bullets_2.jpg?v=2';
const S3 = '/assets/icons/bullets_3.jpg?v=2';
const S4 = '/assets/icons/bullets_4.jpg?v=2';
const ACC = '/assets/icons/accessories_1.jpg?v=2';

export const ICON_SHEET_URLS = [S1, S2, S3, S4, ACC] as const;

const g4 = (sheet: string, col: number, row: number): AtlasEntry => ({
  sheet,
  col,
  row,
  cols: 4,
  rows: 4,
});

const g3 = (sheet: string, col: number, row: number): AtlasEntry => ({
  sheet,
  col,
  row,
  cols: 3,
  rows: 3,
});

/**
 * 全部 58 枚子弹（55 可刷 + 2 基础 + 1 哑弹）一对一专属图标映射，绝不复用。
 */
export const BULLET_ICON_ATLAS: Record<string, AtlasEntry> = {
  // ===== Sheet 1 (4x4 = 16) =====
  attack: g4(S1, 0, 0),
  defend: g4(S1, 1, 0),
  gunslinger_04: g4(S1, 2, 0), // 精确射击
  gunslinger_03: g4(S1, 3, 0), // 滑步射击
  gunslinger_07: g4(S1, 0, 1), // 走火-过量装药
  gunslinger_15: g4(S1, 1, 1), // 金色子弹
  gunslinger_20: g4(S1, 2, 1), // 滑铲
  gunslinger_29: g4(S1, 3, 1), // 走火-发烟火药
  pvp_01: g4(S1, 0, 2),        // 绊索弹
  pvp_06: g4(S1, 1, 2),        // 钩索曳引
  gunslinger_33: g4(S1, 2, 2), // 凝神
  gunslinger_36: g4(S1, 3, 2), // 假目标
  gunslinger_19: g4(S1, 0, 3), // 死亡舞步
  ext_09: g4(S1, 1, 3),        // 弹药回收
  ext_06: g4(S1, 2, 3),        // 破甲重弹
  ext_10: g4(S1, 3, 3),        // 无限轮盘

  // ===== Sheet 2 (4x4 = 16) =====
  gunslinger_01: g4(S2, 0, 0), // 抵进射击
  gunslinger_02: g4(S2, 1, 0), // 冲刺射击
  gunslinger_06: g4(S2, 2, 0), // 躁动
  gunslinger_08: g4(S2, 3, 0), // 走火-待击保管
  gunslinger_09: g4(S2, 0, 1), // 走火-弹药自燃
  gunslinger_10: g4(S2, 1, 1), // 走火-私改弹匣
  gunslinger_11: g4(S2, 2, 1), // 走火-松动扳机
  gunslinger_12: g4(S2, 3, 1), // 走火-枪口乱飘
  gunslinger_13: g4(S2, 0, 2), // 走火-上膛跌落
  gunslinger_14: g4(S2, 1, 2), // 走火-违规清理
  gunslinger_16: g4(S2, 2, 2), // 黄色子弹
  gunslinger_17: g4(S2, 3, 2), // 戕害
  gunslinger_18: g4(S2, 0, 3), // 压制射击
  gunslinger_21: g4(S2, 1, 3), // 英勇冲锋
  gunslinger_22: g4(S2, 2, 3), // 火力侦察
  gunslinger_23: g4(S2, 3, 3), // 赏金

  // ===== Sheet 3 (4x4 = 16) =====
  gunslinger_24: g4(S3, 0, 0), // 经验
  gunslinger_25: g4(S3, 1, 0), // 反思
  gunslinger_26: g4(S3, 2, 0), // 警惕
  gunslinger_27: g4(S3, 3, 0), // 快速拔枪
  gunslinger_28: g4(S3, 0, 1), // 回避
  gunslinger_30: g4(S3, 1, 1), // 自卫反射
  gunslinger_31: g4(S3, 2, 1), // 转枪
  gunslinger_32: g4(S3, 3, 1), // 屏息
  gunslinger_34: g4(S3, 0, 2), // 示警
  gunslinger_35: g4(S3, 1, 2), // 掩蔽
  gunslinger_37: g4(S3, 2, 2), // 绝望舞步
  gunslinger_05: g4(S3, 3, 2), // 蓄势射击
  pvp_02: g4(S3, 0, 3),        // 泥沼烟幕
  pvp_03: g4(S3, 1, 3),        // 定身狙杀
  pvp_04: g4(S3, 2, 3),        // 截击射击
  pvp_05: g4(S3, 3, 3),        // 震荡推弹

  // ===== Sheet 4 (3x3 = 9) =====
  pvp_07: g3(S4, 0, 0),        // 沙尘哑弹
  dud: g3(S4, 0, 0),           // 哑弹衍生物
  pvp_08: g3(S4, 1, 0),        // 压制封锁
  ext_01: g3(S4, 2, 0),        // 滚筒连射
  ext_02: g3(S4, 0, 1),        // 稳步推进
  ext_03: g3(S4, 1, 1),        // 炙热弹壳
  ext_04: g3(S4, 2, 1),        // 警戒点射
  ext_05: g3(S4, 0, 2),        // 震撼弹
  ext_07: g3(S4, 1, 2),        // 撤步狙击
  ext_08: g3(S4, 2, 2),        // 弹片幕墙
};

/**
 * 全部 16 个普通饰品一对一专属图标映射
 */
export const ACCESSORY_ICON_ATLAS: Record<string, AtlasEntry> = {
  bayonet: g4(ACC, 0, 0),
  croc_jacket: g4(ACC, 1, 0),
  recoil_stabilizer: g4(ACC, 2, 0),
  explosive_primer: g4(ACC, 3, 0),
  misfire_frenzy: g4(ACC, 0, 1),
  bullet_charm: g4(ACC, 1, 1),
  twin_trigger: g4(ACC, 2, 1),
  quick_loader: g4(ACC, 3, 1),
  barbed_boots: g4(ACC, 0, 2),
  heavy_barrel: g4(ACC, 1, 2),
  black_powder_can: g4(ACC, 2, 2),
  veteran_goggles: g4(ACC, 3, 2),
  spare_drum: g4(ACC, 0, 3),
  oil_bottle: g4(ACC, 1, 3),
  precision_mold: g4(ACC, 2, 3),
  croissant: g4(ACC, 3, 3),
};

export function atlasCssStyle(entry: AtlasEntry | undefined): React.CSSProperties {
  if (!entry) return {};
  const xPct = entry.cols > 1 ? (entry.col / (entry.cols - 1)) * 100 : 0;
  const yPct = entry.rows > 1 ? (entry.row / (entry.rows - 1)) * 100 : 0;
  return {
    backgroundImage: `url(${entry.sheet})`,
    backgroundSize: `${entry.cols * 100}% ${entry.rows * 100}%`,
    backgroundPosition: `${xPct}% ${yPct}%`,
    backgroundRepeat: 'no-repeat',
  };
}
