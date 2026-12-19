import {
  pickBotSnapshot,
  simulateBattle,
  type BuildSnapshot,
  type MatchResponseDto,
  type RunState,
} from '@rr/shared';
import { UI_TEXT } from './uiText';

const KEY_PLAYER_ID = 'rr_player_id_v1';
const KEY_NICKNAME = 'rr_nickname_v1';
const KEY_ACTIVE_RUN = 'rr_active_run_v3';
const KEY_SETTINGS = 'rr_settings_v1';
const KEY_TUTORIAL_SEEN = 'rr_tutorial_seen_v1';

export type BattleSpeedPref = 'step' | 'normal' | 'fast';

export interface UserSettings {
  soundOn: boolean;
  defaultBattleSpeed: BattleSpeedPref;
}

const DEFAULT_SETTINGS: UserSettings = {
  soundOn: true,
  defaultBattleSpeed: 'normal',
};

export function loadUserSettings(): UserSettings {
  try {
    const raw = localStorage.getItem(KEY_SETTINGS);
    if (!raw) return { ...DEFAULT_SETTINGS };
    const parsed = JSON.parse(raw) as Partial<UserSettings>;
    const speed =
      parsed.defaultBattleSpeed === 'step' ||
      parsed.defaultBattleSpeed === 'normal' ||
      parsed.defaultBattleSpeed === 'fast'
        ? parsed.defaultBattleSpeed
        : 'normal';
    return {
      soundOn: typeof parsed.soundOn === 'boolean' ? parsed.soundOn : true,
      defaultBattleSpeed: speed,
    };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export function saveUserSettings(settings: UserSettings): void {
  try {
    localStorage.setItem(KEY_SETTINGS, JSON.stringify(settings));
  } catch {
    // ignore
  }
}

export function hasSeenTutorial(): boolean {
  try {
    return localStorage.getItem(KEY_TUTORIAL_SEEN) === '1';
  } catch {
    return false;
  }
}

export function markTutorialSeen(): void {
  try {
    localStorage.setItem(KEY_TUTORIAL_SEEN, '1');
  } catch {
    // ignore
  }
}

export function getOrCreatePlayerId(): string {
  try {
    const existing = localStorage.getItem(KEY_PLAYER_ID);
    if (existing && existing.length >= 6) return existing;
    const created =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? `p_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`
        : `p_${Date.now().toString(36)}_anon`;
    localStorage.setItem(KEY_PLAYER_ID, created);
    return created;
  } catch {
    return `p_anon_${Date.now().toString(36)}`;
  }
}

export function hasSavedNickname(): boolean {
  try {
    const v = localStorage.getItem(KEY_NICKNAME);
    return Boolean(v && v.trim().length > 0);
  } catch {
    return false;
  }
}

export function loadSavedNickname(): string {
  try {
    return localStorage.getItem(KEY_NICKNAME) || UI_TEXT.common.defaultNickname;
  } catch {
    return UI_TEXT.common.defaultNickname;
  }
}

export function saveNickname(name: string): string {
  const finalName = name.trim() || UI_TEXT.common.defaultNickname;
  try {
    localStorage.setItem(KEY_NICKNAME, finalName);
  } catch {
    // ignore
  }
  return finalName;
}

export function loadActiveRun(): RunState | null {
  try {
    const raw = localStorage.getItem(KEY_ACTIVE_RUN);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as RunState;
    if (!parsed || !Array.isArray(parsed.wheels) || parsed.wheels.length !== 4) return null;
    if (typeof parsed.globalSeed !== 'number') {
      parsed.globalSeed = parsed.rngSeed || 1;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function saveActiveRun(run: RunState | null): void {
  try {
    if (!run) {
      localStorage.removeItem(KEY_ACTIVE_RUN);
    } else {
      localStorage.setItem(KEY_ACTIVE_RUN, JSON.stringify(run));
    }
  } catch {
    // ignore
  }
}

export interface ClientMatchResult extends MatchResponseDto {
  offlineFallback: boolean;
}

/**
 * 所有战斗随机均来自外部传入的全局派生 seed，保证联机与离线回放 100% 确定性。
 */
export async function requestMatchOrFallback(
  snapshot: BuildSnapshot,
  seed: number,
): Promise<ClientMatchResult> {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    const res = await fetch('/api/match', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ snapshot, seed }),
      signal: controller.signal,
    });
    clearTimeout(timer);
    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`);
    }
    const data = (await res.json()) as MatchResponseDto;
    return { ...data, offlineFallback: false };
  } catch {
    const opponentSnapshot = pickBotSnapshot(snapshot.day, snapshot.wins, seed);
    const battleResult = simulateBattle(snapshot, opponentSnapshot, seed);
    return {
      matchId: `offline_${seed}`,
      opponentSnapshot,
      battleResult,
      matchedFrom: 'bot_pool',
      offlineFallback: true,
    };
  }
}

export function trackTelemetryEvent(input: {
  playerId: string;
  eventType: string;
  day?: number;
  wins?: number;
  payload?: unknown;
}): void {
  try {
    void fetch('/api/telemetry/event', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
      keepalive: true,
    }).catch(() => {
      // 埋点不阻断正常游玩
    });
  } catch {
    // ignore
  }
}

export async function submitRunFinish(
  snapshot: BuildSnapshot,
  finalWins: number,
  finalLosses: number,
): Promise<void> {
  try {
    await fetch('/api/run/finish', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ snapshot, finalWins, finalLosses }),
    });
  } catch {
    // ignore offline errors
  }
}

export interface LeaderboardEntry {
  id: string;
  nickname: string;
  wins: number;
  losses: number;
  day: number;
  gunRelic: string | null;
  accessories: string[];
  createdAt: string;
}

export async function fetchLeaderboard(): Promise<{
  entries: LeaderboardEntry[];
  stats: { snapshotsCount: number; championsCount: number };
} | null> {
  try {
    const res = await fetch('/api/leaderboard');
    if (!res.ok) return null;
    return (await res.json()) as {
      entries: LeaderboardEntry[];
      stats: { snapshotsCount: number; championsCount: number };
    };
  } catch {
    return null;
  }
}
