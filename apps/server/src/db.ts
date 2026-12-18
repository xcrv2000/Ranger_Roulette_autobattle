import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import {
  GAME_VERSION,
  SeededRng,
  pickBotSnapshot,
  type BuildSnapshot,
} from '@rr/shared';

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

  saveSnapshot(snap: BuildSnapshot): string {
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
  ): { snapshot: BuildSnapshot; matchedFrom: 'exact_player' | 'same_day_player' | 'bot_pool' } {
    const rng = new SeededRng(seed ^ 0x5a5a5a5a);

    // Tier 1: 同版本、同天、胜场差 <= 1、非本人
    const exactRows = this.db
      .prepare(
        `SELECT payload FROM snapshots
         WHERE version = ? AND day = ? AND ABS(wins - ?) <= 1 AND player_id != ?
         ORDER BY created_at DESC LIMIT 30`,
      )
      .all(GAME_VERSION, snap.day, snap.wins, snap.playerId) as Array<{ payload: string }>;

    if (exactRows.length > 0) {
      const picked = rng.pick(exactRows)!;
      return {
        snapshot: JSON.parse(picked.payload) as BuildSnapshot,
        matchedFrom: 'exact_player',
      };
    }

    // Tier 2: 同版本、同天、非本人
    const sameDayRows = this.db
      .prepare(
        `SELECT payload FROM snapshots
         WHERE version = ? AND day = ? AND player_id != ?
         ORDER BY created_at DESC LIMIT 30`,
      )
      .all(GAME_VERSION, snap.day, snap.playerId) as Array<{ payload: string }>;

    if (sameDayRows.length > 0) {
      const picked = rng.pick(sameDayRows)!;
      return {
        snapshot: JSON.parse(picked.payload) as BuildSnapshot,
        matchedFrom: 'same_day_player',
      };
    }

    // Tier 3: 冷启动预设 AI 枪手池兜底
    return {
      snapshot: pickBotSnapshot(snap.day, snap.wins, seed),
      matchedFrom: 'bot_pool',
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
