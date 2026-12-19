import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import {
  GAME_VERSION,
  MAX_LOSSES,
  SeededRng,
  getAccessoryDef,
  getCardDef,
  getGunRelicDef,
  pickBotSnapshot,
  type BattleResult,
  type BuildSnapshot,
  type GunRelicId,
} from '@rr/shared';

export type MatchedFromSource = 'exact_player' | 'same_wins_higher_hp' | 'bot_pool';

export interface AnalyticsReport {
  version: string;
  windowDays: number | null;
  generatedAt: string;
  overview: {
    totalUniquePlayers: number;
    dau24h: number;
    wau7d: number;
    totalBattles: number;
    battles24h: number;
    exactMatchCount: number;
    higherHpMatchCount: number;
    botMatchCount: number;
    realPvpRate: number;
    overallPlayerWinRate: number;
    drawRate: number;
    avgRounds: number;
    totalRunsFinished: number;
    champions12Win: number;
    championRate: number;
    avgFinalWins: number;
    snapshotPoolTotal: number;
  };
  snapshotPoolMatrix: Array<{
    wins: number;
    losses: number;
    hearts: number;
    count: number;
  }>;
  winsCurve: Array<{
    wins: number;
    battles: number;
    playerWinRate: number;
    realPvpRate: number;
    avgRounds: number;
  }>;
  cardBalance: Array<{
    cardId: string;
    name: string;
    rarity: string;
    battles: number;
    pickRate: number;
    winRate: number;
    avgStar: number;
  }>;
  accessoryBalance: Array<{
    accessoryId: string;
    name: string;
    battles: number;
    pickRate: number;
    winRate: number;
  }>;
  gunRelicBalance: Array<{
    gunRelicId: string;
    name: string;
    battles: number;
    pickRate: number;
    winRate: number;
    avgRounds: number;
  }>;
  labTelemetry: {
    eventCounts: Record<string, number>;
    topInspirationTags: Array<{ tag: string; picks: number }>;
  };
}

export interface HallOfFameEntry {
  id: string;
  playerId: string;
  nickname: string;
  wins: number;
  losses: number;
  day: number;
  gunRelic: string | null;
  accessories: string[];
  createdAt: string;
}

export interface DevAnnotationEntry {
  id: string;
  screen: string;
  targetLabel: string;
  category: string;
  note: string;
  resolved: boolean;
  createdAt: string;
}

export class GameDatabase {
  private db: DatabaseSync;

  constructor(dbPath: string) {
    const dir = path.dirname(dbPath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    this.db = new DatabaseSync(dbPath);
    this.db.exec(`
      PRAGMA journal_mode = WAL;
      CREATE TABLE IF NOT EXISTS snapshots (
        id TEXT PRIMARY KEY,
        version TEXT NOT NULL,
        player_id TEXT NOT NULL,
        nickname TEXT NOT NULL,
        day INTEGER NOT NULL,
        wins INTEGER NOT NULL,
        losses INTEGER NOT NULL,
        payload TEXT NOT NULL,
        created_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_snapshots_match
        ON snapshots(version, day, wins, created_at DESC);
      CREATE INDEX IF NOT EXISTS idx_snapshots_wins_losses
        ON snapshots(version, wins, losses, created_at DESC);

      CREATE TABLE IF NOT EXISTS hall_of_fame (
        id TEXT PRIMARY KEY,
        player_id TEXT NOT NULL,
        nickname TEXT NOT NULL,
        wins INTEGER NOT NULL,
        losses INTEGER NOT NULL,
        day INTEGER NOT NULL,
        gun_relic TEXT,
        payload TEXT NOT NULL,
        created_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_hof_rank
        ON hall_of_fame(wins DESC, losses ASC, created_at DESC);

      CREATE TABLE IF NOT EXISTS battle_logs (
        id TEXT PRIMARY KEY,
        version TEXT NOT NULL,
        player_id TEXT NOT NULL,
        nickname TEXT NOT NULL,
        day INTEGER NOT NULL,
        wins INTEGER NOT NULL,
        losses INTEGER NOT NULL,
        matched_from TEXT NOT NULL,
        opponent_id TEXT NOT NULL,
        opponent_wins INTEGER NOT NULL,
        opponent_losses INTEGER NOT NULL,
        winner TEXT NOT NULL,
        is_draw INTEGER NOT NULL DEFAULT 0,
        draw_reason TEXT,
        rounds INTEGER NOT NULL,
        player_damage INTEGER NOT NULL,
        opponent_damage INTEGER NOT NULL,
        player_gun_relic TEXT,
        player_accessories TEXT NOT NULL,
        player_cards TEXT NOT NULL,
        opponent_gun_relic TEXT,
        created_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_battle_logs_ver_time
        ON battle_logs(version, created_at DESC);
      CREATE INDEX IF NOT EXISTS idx_battle_logs_ver_wins
        ON battle_logs(version, wins);

      CREATE TABLE IF NOT EXISTS telemetry_events (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        version TEXT NOT NULL,
        player_id TEXT NOT NULL,
        event_type TEXT NOT NULL,
        day INTEGER,
        wins INTEGER,
        payload TEXT,
        created_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_telemetry_ver_time
        ON telemetry_events(version, created_at DESC);

      CREATE TABLE IF NOT EXISTS dev_annotations (
        id TEXT PRIMARY KEY,
        screen TEXT NOT NULL,
        target_label TEXT NOT NULL,
        category TEXT NOT NULL,
        note TEXT NOT NULL,
        resolved INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS dev_text_overrides (
        key TEXT PRIMARY KEY,
        payload TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
    `);
  }

  hasAnyActiveBullet(snap: BuildSnapshot): boolean {
    return snap.wheels.some((w) => w.unlocked && w.bullets.length > 0);
  }

  saveSnapshot(snap: BuildSnapshot): string | null {
    // 至少有 1 枚活跃弹匣子弹的真实构筑才纳入快照池，避免全空弹匣污染对手池
    if (!this.hasAnyActiveBullet(snap)) {
      return null;
    }
    const id = `snap_${crypto.randomBytes(8).toString('hex')}`;
    const now = new Date().toISOString();
    const stored: BuildSnapshot = {
      ...snap,
      snapshotId: id,
      version: GAME_VERSION,
      isBot: false,
      createdAt: now,
    };
    const stmt = this.db.prepare(`
      INSERT INTO snapshots (id, version, player_id, nickname, day, wins, losses, payload, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    stmt.run(
      id,
      GAME_VERSION,
      snap.playerId,
      snap.nickname,
      snap.day,
      snap.wins,
      snap.losses,
      JSON.stringify(stored),
      now,
    );
    return id;
  }

  findOpponentSnapshot(
    snap: BuildSnapshot,
    seed: number,
  ): { snapshot: BuildSnapshot; matchedFrom: MatchedFromSource } {
    const rng = new SeededRng(seed ^ 0x5a5a5a5a);

    // 新匹配规则：同版本、胜场数完全相同（wins = snap.wins），
    // 且剩余血量（MAX_LOSSES - losses）与我方持平或更多（即 losses <= snap.losses），不排除本人历史快照
    const eligibleRows = this.db
      .prepare(
        `SELECT losses, payload FROM snapshots
         WHERE version = ? AND wins = ? AND losses <= ?
         ORDER BY created_at DESC LIMIT 40`,
      )
      .all(GAME_VERSION, snap.wins, snap.losses) as Array<{
      losses: number;
      payload: string;
    }>;

    if (eligibleRows.length > 0) {
      const picked = rng.pick(eligibleRows)!;
      const opponentSnapshot = JSON.parse(picked.payload) as BuildSnapshot;
      // 匹配时同步对方基础最大血量与我方一致，构筑保持不动
      opponentSnapshot.maxHp = snap.maxHp;
      return {
        snapshot: opponentSnapshot,
        matchedFrom: picked.losses === snap.losses ? 'exact_player' : 'same_wins_higher_hp',
      };
    }

    // 兜底：若当前池中无符合条件的快照，回落到预设 AI 枪手池
    const botSnapshot = pickBotSnapshot(snap.day, snap.wins, seed);
    botSnapshot.maxHp = snap.maxHp;
    return {
      snapshot: botSnapshot,
      matchedFrom: 'bot_pool',
    };
  }

  recordBattleLog(input: {
    matchId: string;
    playerSnapshot: BuildSnapshot;
    opponentSnapshot: BuildSnapshot;
    matchedFrom: MatchedFromSource;
    battleResult: BattleResult;
  }): void {
    const { matchId, playerSnapshot, opponentSnapshot, matchedFrom, battleResult } = input;
    const now = new Date().toISOString();

    // 仅统计活跃弹匣内携带的子弹（去重并记录最高星级，方便计算卡牌出场率与胜率）
    const cardMaxStar = new Map<string, number>();
    for (const w of playerSnapshot.wheels) {
      if (!w.unlocked) continue;
      for (const b of w.bullets) {
        const cur = cardMaxStar.get(b.cardId) ?? 0;
        if (b.star > cur) cardMaxStar.set(b.cardId, b.star);
      }
    }
    const compactCards = Array.from(cardMaxStar.entries()).map(([cardId, star]) => ({
      cardId,
      star,
    }));

    this.db
      .prepare(
        `INSERT INTO battle_logs (
           id, version, player_id, nickname, day, wins, losses,
           matched_from, opponent_id, opponent_wins, opponent_losses,
           winner, is_draw, draw_reason, rounds,
           player_damage, opponent_damage,
           player_gun_relic, player_accessories, player_cards,
           opponent_gun_relic, created_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        matchId,
        GAME_VERSION,
        playerSnapshot.playerId,
        playerSnapshot.nickname,
        playerSnapshot.day,
        playerSnapshot.wins,
        playerSnapshot.losses,
        matchedFrom,
        opponentSnapshot.snapshotId ?? opponentSnapshot.playerId,
        opponentSnapshot.wins,
        opponentSnapshot.losses,
        battleResult.winner,
        battleResult.isDraw ? 1 : 0,
        battleResult.drawReason ?? null,
        battleResult.rounds,
        battleResult.playerDamageDealt,
        battleResult.opponentDamageDealt,
        playerSnapshot.gunRelic ?? null,
        JSON.stringify(playerSnapshot.accessories ?? []),
        JSON.stringify(compactCards),
        opponentSnapshot.gunRelic ?? null,
        now,
      );
  }

  recordTelemetryEvent(input: {
    playerId: string;
    eventType: string;
    day?: number;
    wins?: number;
    payload?: unknown;
  }): void {
    const now = new Date().toISOString();
    this.db
      .prepare(
        `INSERT INTO telemetry_events (version, player_id, event_type, day, wins, payload, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        GAME_VERSION,
        input.playerId,
        input.eventType,
        typeof input.day === 'number' ? input.day : null,
        typeof input.wins === 'number' ? input.wins : null,
        input.payload !== undefined ? JSON.stringify(input.payload) : null,
        now,
      );
  }

  getAnalyticsReport(windowDays: number | null = 14): AnalyticsReport {
    const nowMs = Date.now();
    const cutoffIso =
      windowDays && windowDays > 0
        ? new Date(nowMs - windowDays * 86400 * 1000).toISOString()
        : null;
    const cutoff24h = new Date(nowMs - 86400 * 1000).toISOString();
    const cutoff7d = new Date(nowMs - 7 * 86400 * 1000).toISOString();

    const battleRows = (
      cutoffIso
        ? this.db
            .prepare(
              `SELECT player_id, wins, matched_from, winner, is_draw, rounds,
                      player_gun_relic, player_accessories, player_cards, created_at
               FROM battle_logs WHERE version = ? AND created_at >= ?`,
            )
            .all(GAME_VERSION, cutoffIso)
        : this.db
            .prepare(
              `SELECT player_id, wins, matched_from, winner, is_draw, rounds,
                      player_gun_relic, player_accessories, player_cards, created_at
               FROM battle_logs WHERE version = ?`,
            )
            .all(GAME_VERSION)
    ) as Array<{
      player_id: string;
      wins: number;
      matched_from: string;
      winner: string;
      is_draw: number;
      rounds: number;
      player_gun_relic: string | null;
      player_accessories: string;
      player_cards: string;
      created_at: string;
    }>;

    const totalBattles = battleRows.length;
    const uniquePlayers = new Set<string>();
    const dauSet = new Set<string>();
    const wauSet = new Set<string>();
    let battles24h = 0;
    let exactMatchCount = 0;
    let higherHpMatchCount = 0;
    let botMatchCount = 0;
    let playerWinCount = 0;
    let drawCount = 0;
    let totalRounds = 0;

    const winsBuckets = new Map<
      number,
      { battles: number; wins: number; realPvp: number; rounds: number }
    >();
    const cardStats = new Map<string, { battles: number; wins: number; starSum: number }>();
    const accStats = new Map<string, { battles: number; wins: number }>();
    const gunStats = new Map<string, { battles: number; wins: number; rounds: number }>();

    for (const r of battleRows) {
      uniquePlayers.add(r.player_id);
      if (r.created_at >= cutoff24h) {
        dauSet.add(r.player_id);
        battles24h += 1;
      }
      if (r.created_at >= cutoff7d) {
        wauSet.add(r.player_id);
      }
      const isPlayerWin = r.winner === 'player';
      if (isPlayerWin) playerWinCount += 1;
      if (r.is_draw === 1) drawCount += 1;
      totalRounds += r.rounds;

      const isRealPvp = r.matched_from !== 'bot_pool';
      if (r.matched_from === 'exact_player') exactMatchCount += 1;
      else if (r.matched_from === 'same_wins_higher_hp') higherHpMatchCount += 1;
      else botMatchCount += 1;

      const wb = winsBuckets.get(r.wins) ?? { battles: 0, wins: 0, realPvp: 0, rounds: 0 };
      wb.battles += 1;
      if (isPlayerWin) wb.wins += 1;
      if (isRealPvp) wb.realPvp += 1;
      wb.rounds += r.rounds;
      winsBuckets.set(r.wins, wb);

      const gunKey = r.player_gun_relic ?? 'none';
      const gs = gunStats.get(gunKey) ?? { battles: 0, wins: 0, rounds: 0 };
      gs.battles += 1;
      if (isPlayerWin) gs.wins += 1;
      gs.rounds += r.rounds;
      gunStats.set(gunKey, gs);

      try {
        const accs = JSON.parse(r.player_accessories) as string[];
        for (const accId of accs) {
          const st = accStats.get(accId) ?? { battles: 0, wins: 0 };
          st.battles += 1;
          if (isPlayerWin) st.wins += 1;
          accStats.set(accId, st);
        }
      } catch {
        // ignore
      }

      try {
        const cards = JSON.parse(r.player_cards) as Array<{ cardId: string; star: number }>;
        for (const c of cards) {
          const st = cardStats.get(c.cardId) ?? { battles: 0, wins: 0, starSum: 0 };
          st.battles += 1;
          if (isPlayerWin) st.wins += 1;
          st.starSum += c.star || 1;
          cardStats.set(c.cardId, st);
        }
      } catch {
        // ignore
      }
    }

    // 补充历史快照里的独立玩家数（兼容旧数据）
    const snapPlayerRows = this.db
      .prepare('SELECT DISTINCT player_id FROM snapshots WHERE version = ?')
      .all(GAME_VERSION) as Array<{ player_id: string }>;
    for (const sp of snapPlayerRows) uniquePlayers.add(sp.player_id);

    const hofRows = (
      cutoffIso
        ? this.db
            .prepare('SELECT wins FROM hall_of_fame WHERE created_at >= ?')
            .all(cutoffIso)
        : this.db.prepare('SELECT wins FROM hall_of_fame').all()
    ) as Array<{ wins: number }>;
    const totalRunsFinished = hofRows.length;
    const champions12Win = hofRows.filter((h) => h.wins >= 12).length;
    const avgFinalWins =
      totalRunsFinished > 0
        ? Number((hofRows.reduce((s, h) => s + h.wins, 0) / totalRunsFinished).toFixed(2))
        : 0;

    const snapMatrixRows = this.db
      .prepare(
        `SELECT wins, losses, COUNT(*) as cnt FROM snapshots
         WHERE version = ?
         GROUP BY wins, losses
         ORDER BY wins ASC, losses ASC`,
      )
      .all(GAME_VERSION) as Array<{ wins: number; losses: number; cnt: number }>;
    const snapshotPoolTotal = snapMatrixRows.reduce((s, r) => s + Number(r.cnt), 0);

    const telemetryRows = (
      cutoffIso
        ? this.db
            .prepare(
              'SELECT event_type, payload FROM telemetry_events WHERE version = ? AND created_at >= ?',
            )
            .all(GAME_VERSION, cutoffIso)
        : this.db
            .prepare('SELECT event_type, payload FROM telemetry_events WHERE version = ?')
            .all(GAME_VERSION)
    ) as Array<{ event_type: string; payload: string | null }>;

    const eventCounts: Record<string, number> = {};
    const tagPicks = new Map<string, number>();
    for (const te of telemetryRows) {
      eventCounts[te.event_type] = (eventCounts[te.event_type] ?? 0) + 1;
      if (te.event_type === 'inspiration_pick' && te.payload) {
        try {
          const parsed = JSON.parse(te.payload) as { tags?: string[] };
          for (const tag of parsed.tags ?? []) {
            tagPicks.set(tag, (tagPicks.get(tag) ?? 0) + 1);
          }
        } catch {
          // ignore
        }
      }
    }

    const pct = (num: number, den: number) =>
      den > 0 ? Number(((num / den) * 100).toFixed(1)) : 0;

    return {
      version: GAME_VERSION,
      windowDays,
      generatedAt: new Date().toISOString(),
      overview: {
        totalUniquePlayers: uniquePlayers.size,
        dau24h: dauSet.size,
        wau7d: wauSet.size,
        totalBattles,
        battles24h,
        exactMatchCount,
        higherHpMatchCount,
        botMatchCount,
        realPvpRate: pct(exactMatchCount + higherHpMatchCount, totalBattles),
        overallPlayerWinRate: pct(playerWinCount, totalBattles),
        drawRate: pct(drawCount, totalBattles),
        avgRounds: totalBattles > 0 ? Number((totalRounds / totalBattles).toFixed(2)) : 0,
        totalRunsFinished,
        champions12Win,
        championRate: pct(champions12Win, totalRunsFinished),
        avgFinalWins,
        snapshotPoolTotal,
      },
      snapshotPoolMatrix: snapMatrixRows.map((r) => ({
        wins: r.wins,
        losses: r.losses,
        hearts: MAX_LOSSES - r.losses,
        count: Number(r.cnt),
      })),
      winsCurve: Array.from(winsBuckets.entries())
        .sort((a, b) => a[0] - b[0])
        .map(([wins, wb]) => ({
          wins,
          battles: wb.battles,
          playerWinRate: pct(wb.wins, wb.battles),
          realPvpRate: pct(wb.realPvp, wb.battles),
          avgRounds: Number((wb.rounds / wb.battles).toFixed(2)),
        })),
      cardBalance: Array.from(cardStats.entries())
        .map(([cardId, st]) => {
          const def = getCardDef(cardId);
          return {
            cardId,
            name: def?.name ?? cardId,
            rarity: def?.rarity ?? 'unknown',
            battles: st.battles,
            pickRate: pct(st.battles, totalBattles),
            winRate: pct(st.wins, st.battles),
            avgStar: Number((st.starSum / st.battles).toFixed(2)),
          };
        })
        .sort((a, b) => b.battles - a.battles || b.winRate - a.winRate),
      accessoryBalance: Array.from(accStats.entries())
        .map(([accessoryId, st]) => {
          const def = getAccessoryDef(accessoryId);
          return {
            accessoryId,
            name: def?.name ?? accessoryId,
            battles: st.battles,
            pickRate: pct(st.battles, totalBattles),
            winRate: pct(st.wins, st.battles),
          };
        })
        .sort((a, b) => b.battles - a.battles || b.winRate - a.winRate),
      gunRelicBalance: Array.from(gunStats.entries())
        .map(([gunRelicId, st]) => {
          const def =
            gunRelicId === 'none' ? undefined : getGunRelicDef(gunRelicId as GunRelicId);
          return {
            gunRelicId,
            name: gunRelicId === 'none' ? '未装配新弹匣' : def?.name ?? gunRelicId,
            battles: st.battles,
            pickRate: pct(st.battles, totalBattles),
            winRate: pct(st.wins, st.battles),
            avgRounds: Number((st.rounds / st.battles).toFixed(2)),
          };
        })
        .sort((a, b) => b.battles - a.battles),
      labTelemetry: {
        eventCounts,
        topInspirationTags: Array.from(tagPicks.entries())
          .map(([tag, picks]) => ({ tag, picks }))
          .sort((a, b) => b.picks - a.picks),
      },
    };
  }

  recordHallOfFame(snap: BuildSnapshot, finalWins: number, finalLosses: number): string {
    const id = `hof_${crypto.randomBytes(8).toString('hex')}`;
    const now = new Date().toISOString();
    this.db
      .prepare(
        `INSERT INTO hall_of_fame (id, player_id, nickname, wins, losses, day, gun_relic, payload, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        id,
        snap.playerId,
        snap.nickname,
        finalWins,
        finalLosses,
        snap.day,
        snap.gunRelic ?? null,
        JSON.stringify(snap),
        now,
      );
    return id;
  }

  getLeaderboard(limit = 20): HallOfFameEntry[] {
    const rows = this.db
      .prepare(
        `SELECT id, player_id, nickname, wins, losses, day, gun_relic, payload, created_at
         FROM hall_of_fame
         ORDER BY wins DESC, losses ASC, created_at DESC
         LIMIT ?`,
      )
      .all(limit) as Array<{
      id: string;
      player_id: string;
      nickname: string;
      wins: number;
      losses: number;
      day: number;
      gun_relic: string | null;
      payload: string;
      created_at: string;
    }>;

    return rows.map((r) => {
      let accessories: string[] = [];
      try {
        const parsed = JSON.parse(r.payload) as BuildSnapshot;
        accessories = parsed.accessories ?? [];
      } catch {
        // ignore
      }
      return {
        id: r.id,
        playerId: r.player_id,
        nickname: r.nickname,
        wins: r.wins,
        losses: r.losses,
        day: r.day,
        gunRelic: r.gun_relic,
        accessories,
        createdAt: r.created_at,
      };
    });
  }

  getStats(): { snapshotsCount: number; championsCount: number } {
    const sRow = this.db
      .prepare('SELECT COUNT(*) as cnt FROM snapshots WHERE version = ?')
      .get(GAME_VERSION) as { cnt: number };
    const cRow = this.db
      .prepare('SELECT COUNT(*) as cnt FROM hall_of_fame WHERE wins >= 12')
      .get() as { cnt: number };
    return {
      snapshotsCount: Number(sRow?.cnt ?? 0),
      championsCount: Number(cRow?.cnt ?? 0),
    };
  }

  listAnnotations(): DevAnnotationEntry[] {
    const rows = this.db
      .prepare(
        `SELECT id, screen, target_label, category, note, resolved, created_at
         FROM dev_annotations
         ORDER BY created_at ASC`,
      )
      .all() as Array<{
      id: string;
      screen: string;
      target_label: string;
      category: string;
      note: string;
      resolved: number;
      created_at: string;
    }>;

    return rows.map((r) => ({
      id: r.id,
      screen: r.screen,
      targetLabel: r.target_label,
      category: r.category,
      note: r.note,
      resolved: r.resolved === 1,
      createdAt: r.created_at,
    }));
  }

  createAnnotation(input: {
    screen: string;
    targetLabel: string;
    category: string;
    note: string;
  }): DevAnnotationEntry {
    const id = `ann_${crypto.randomBytes(6).toString('hex')}`;
    const now = new Date().toISOString();
    this.db
      .prepare(
        `INSERT INTO dev_annotations (id, screen, target_label, category, note, resolved, created_at)
         VALUES (?, ?, ?, ?, ?, 0, ?)`,
      )
      .run(id, input.screen, input.targetLabel, input.category, input.note, now);
    return {
      id,
      screen: input.screen,
      targetLabel: input.targetLabel,
      category: input.category,
      note: input.note,
      resolved: false,
      createdAt: now,
    };
  }

  updateAnnotation(
    id: string,
    patch: { note?: string; category?: string; resolved?: boolean },
  ): DevAnnotationEntry | null {
    const existing = this.db
      .prepare(
        `SELECT id, screen, target_label, category, note, resolved, created_at
         FROM dev_annotations WHERE id = ?`,
      )
      .get(id) as
      | {
          id: string;
          screen: string;
          target_label: string;
          category: string;
          note: string;
          resolved: number;
          created_at: string;
        }
      | undefined;
    if (!existing) return null;

    const nextNote = typeof patch.note === 'string' ? patch.note : existing.note;
    const nextCategory = typeof patch.category === 'string' ? patch.category : existing.category;
    const nextResolved =
      typeof patch.resolved === 'boolean' ? (patch.resolved ? 1 : 0) : existing.resolved;

    this.db
      .prepare(
        `UPDATE dev_annotations SET note = ?, category = ?, resolved = ? WHERE id = ?`,
      )
      .run(nextNote, nextCategory, nextResolved, id);

    return {
      id: existing.id,
      screen: existing.screen,
      targetLabel: existing.target_label,
      category: nextCategory,
      note: nextNote,
      resolved: nextResolved === 1,
      createdAt: existing.created_at,
    };
  }

  deleteAnnotation(id: string): boolean {
    const result = this.db.prepare('DELETE FROM dev_annotations WHERE id = ?').run(id);
    return Number(result.changes) > 0;
  }

  clearAnnotations(): void {
    this.db.prepare('DELETE FROM dev_annotations').run();
  }

  getTextOverride<T>(key: 'uiText' | 'gameTexts'): T | null {
    const row = this.db
      .prepare('SELECT payload FROM dev_text_overrides WHERE key = ?')
      .get(key) as { payload: string } | undefined;
    if (!row) return null;
    try {
      return JSON.parse(row.payload) as T;
    } catch {
      return null;
    }
  }

  saveTextOverride(key: 'uiText' | 'gameTexts', payload: unknown): void {
    const now = new Date().toISOString();
    this.db
      .prepare(
        `INSERT INTO dev_text_overrides (key, payload, updated_at)
         VALUES (?, ?, ?)
         ON CONFLICT(key) DO UPDATE SET payload = excluded.payload, updated_at = excluded.updated_at`,
      )
      .run(key, JSON.stringify(payload), now);
  }
}
