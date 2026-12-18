import { getAccessoryDef, getGunRelicDef } from '../data/accessories.js';
import { getCardDef } from '../data/cards.js';
import {
  MAX_LOSSES,
  MAX_ORDINARY_ACCESSORIES,
  TARGET_WINS,
  getMaxHpForDay,
  type BuildSnapshot,
} from '../types.js';

export interface SnapshotValidationResult {
  valid: boolean;
  error?: string;
}

export function validateBuildSnapshot(snap: unknown): SnapshotValidationResult {
  if (!snap || typeof snap !== 'object') {
    return { valid: false, error: '快照格式无效' };
  }
  const s = snap as BuildSnapshot;
  if (typeof s.playerId !== 'string' || s.playerId.length < 3 || s.playerId.length > 80) {
    return { valid: false, error: 'playerId 无效' };
  }
  if (typeof s.nickname !== 'string' || s.nickname.trim().length === 0 || s.nickname.length > 24) {
    return { valid: false, error: '昵称长度需在1~24字符内' };
  }
  if (!Number.isInteger(s.day) || s.day < 1 || s.day > 25) {
    return { valid: false, error: 'day 范围非法' };
  }
  if (!Number.isInteger(s.wins) || s.wins < 0 || s.wins >= TARGET_WINS) {
    return { valid: false, error: 'wins 范围非法' };
  }
  if (!Number.isInteger(s.losses) || s.losses < 0 || s.losses >= MAX_LOSSES) {
    return { valid: false, error: 'losses 范围非法' };
  }
  const expectedHp = getMaxHpForDay(s.day);
  if (s.maxHp !== expectedHp) {
    return { valid: false, error: `maxHp 校验失败（期望 ${expectedHp}）` };
  }
  if (!Array.isArray(s.wheels) || s.wheels.length !== 4) {
    return { valid: false, error: '弹匣数量必须为4' };
  }

  let totalBullets = 0;
  for (let wi = 0; wi < 4; wi++) {
    const w = s.wheels[wi];
    if (!w || typeof w.unlocked !== 'boolean' || !Array.isArray(w.bullets)) {
      return { valid: false, error: `弹匣 ${wi + 1} 结构无效` };
    }
    if (w.bullets.length > 40) {
      return { valid: false, error: `弹匣 ${wi + 1} 子弹数量异常` };
    }
    for (const b of w.bullets) {
      if (!b || typeof b.cardId !== 'string' || !getCardDef(b.cardId) || b.cardId === 'dud') {
        return { valid: false, error: `包含非法子弹: ${String(b?.cardId)}` };
      }
      if (b.star !== 1 && b.star !== 2 && b.star !== 3) {
        return { valid: false, error: `非法星级: ${String(b.star)}` };
      }
      totalBullets += 1;
    }
  }
  if (totalBullets > 120) {
    return { valid: false, error: '总子弹数量超出上限' };
  }

  if (!Array.isArray(s.accessories) || s.accessories.length > MAX_ORDINARY_ACCESSORIES) {
    return { valid: false, error: '普通饰品数量超出上限(4)' };
  }
  for (const accId of s.accessories) {
    if (typeof accId !== 'string' || !getAccessoryDef(accId)) {
      return { valid: false, error: `非法饰品: ${String(accId)}` };
    }
  }

  if (s.gunRelic !== null && s.gunRelic !== undefined) {
    if (s.day < 4) {
      return { valid: false, error: '第4天前不可拥有新弹匣饰品' };
    }
    if (!getGunRelicDef(s.gunRelic)) {
      return { valid: false, error: `非法新弹匣饰品: ${String(s.gunRelic)}` };
    }
  }

  return { valid: true };
}
