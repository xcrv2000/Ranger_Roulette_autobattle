import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import Fastify from 'fastify';
import cors from '@fastify/cors';
import fastifyStatic from '@fastify/static';
import {
  GAME_VERSION,
  applyGameTextsPatch,
  simulateBattle,
  validateBuildSnapshot,
  type BuildSnapshot,
  type MatchRequestDto,
  type MatchResponseDto,
  type PartialGameTextsBundle,
} from '@rr/shared';
import { GameDatabase, type DevAnnotationEntry } from './db.js';
import { renderAdminDashboardHtml } from './adminDashboard.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 3001);
const HOST = process.env.HOST || '0.0.0.0';
const ADMIN_TOKEN = (process.env.ADMIN_TOKEN || '').trim();
const DB_PATH = process.env.DB_PATH || path.resolve(__dirname, '../../../data/roaming-roulette.db');
const WEB_DIST_DIR =
  process.env.WEB_DIST_DIR || path.resolve(__dirname, '../../web/dist');
const REPO_ROOT = path.resolve(__dirname, '../../..');
const UI_TEXT_SOURCE_PATH = path.resolve(REPO_ROOT, 'apps/web/src/data/uiText.json');
const GAME_TEXTS_SOURCE_PATH = path.resolve(REPO_ROOT, 'packages/shared/src/data/gameTexts.json');
const ANNOTATIONS_MD_PATH = path.join(path.dirname(DB_PATH), 'dev_annotations.md');
const CAN_WRITE_SOURCE =
  process.env.DISABLE_SOURCE_WRITE !== 'true' &&
  fs.existsSync(UI_TEXT_SOURCE_PATH) &&
  fs.existsSync(GAME_TEXTS_SOURCE_PATH);

function formatAnnotationsMarkdown(entries: DevAnnotationEntry[]): string {
  const open = entries.filter((e) => !e.resolved);
  const done = entries.filter((e) => e.resolved);
  const lines: string[] = ['## 实机批注反馈', ''];
  if (open.length === 0) {
    lines.push('（当前暂无未处理批注）');
  } else {
    open.forEach((a, idx) => {
      lines.push(`${idx + 1}. **[${a.screen}] ${a.targetLabel}**（${a.category}）：${a.note}`);
    });
  }
  if (done.length > 0) {
    lines.push('', '### 已处理', '');
    done.forEach((a, idx) => {
      lines.push(`${idx + 1}. ~~[${a.screen}] ${a.targetLabel}（${a.category}）：${a.note}~~`);
    });
  }
  lines.push('');
  return lines.join('\n');
}

function syncAnnotationsMarkdownFile(dbInst: GameDatabase): void {
  try {
    const md = formatAnnotationsMarkdown(dbInst.listAnnotations());
    fs.writeFileSync(ANNOTATIONS_MD_PATH, md, 'utf8');
  } catch {
    // 忽略只读环境写入失败
  }
}

function readJsonIfExists<T>(filePath: string): T | null {
  try {
    if (!fs.existsSync(filePath)) return null;
    return JSON.parse(fs.readFileSync(filePath, 'utf8')) as T;
  } catch {
    return null;
  }
}

const db = new GameDatabase(DB_PATH);
// 启动时加载服务端已保存的文案覆盖到内存引擎
const savedGameTexts = db.getTextOverride<PartialGameTextsBundle>('gameTexts');
if (savedGameTexts) {
  applyGameTextsPatch(savedGameTexts);
}
const app = Fastify({ logger: true });

await app.register(cors, { origin: true });

app.get('/api/health', async () => {
  return {
    ok: true,
    version: GAME_VERSION,
    stats: db.getStats(),
  };
});

app.post<{ Body: MatchRequestDto }>('/api/match', async (request, reply) => {
  const snapshot = request.body?.snapshot;
  const check = validateBuildSnapshot(snapshot);
  if (!check.valid) {
    return reply.status(400).send({ error: check.error || '快照校验失败' });
  }

  const rawSeed = request.body?.seed;
  const seed =
    typeof rawSeed === 'number' && Number.isInteger(rawSeed) && rawSeed >= 1 && rawSeed <= 2147483647
      ? rawSeed
      : crypto.randomInt(1, 2147483647);
  // 先按新规则（同胜场、血量持平或更高、非本人）匹配对手，再将有效非空构筑纳入快照池
  const { snapshot: opponentSnapshot, matchedFrom } = db.findOpponentSnapshot(snapshot, seed);
  db.saveSnapshot(snapshot);

  const matchId = `match_${crypto.randomBytes(6).toString('hex')}`;
  const battleResult = simulateBattle(snapshot, opponentSnapshot, seed);

  // 记录后台运营与平衡数据（单局战斗日志、卡组/饰品/新弹匣胜率与匹配来源）
  try {
    db.recordBattleLog({
      matchId,
      playerSnapshot: snapshot,
      opponentSnapshot,
      matchedFrom,
      battleResult,
    });
  } catch (err) {
    app.log.warn({ err }, 'Failed to record battle_logs telemetry');
  }

  const response: MatchResponseDto = {
    matchId,
    opponentSnapshot,
    battleResult,
    matchedFrom,
  };
  return response;
});

app.post<{
  Body: {
    playerId?: string;
    eventType?: string;
    day?: number;
    wins?: number;
    payload?: unknown;
  };
}>('/api/telemetry/event', async (request, reply) => {
  const { playerId, eventType, day, wins, payload } = request.body ?? {};
  if (
    typeof playerId !== 'string' ||
    playerId.length < 3 ||
    playerId.length > 80 ||
    typeof eventType !== 'string' ||
    eventType.length < 2 ||
    eventType.length > 48
  ) {
    return reply.status(400).send({ ok: false });
  }
  try {
    db.recordTelemetryEvent({
      playerId,
      eventType,
      day: typeof day === 'number' ? Math.floor(day) : undefined,
      wins: typeof wins === 'number' ? Math.floor(wins) : undefined,
      payload,
    });
  } catch {
    // 埋点记录不阻断正常请求
  }
  return { ok: true };
});

function checkAdminAccess(request: {
  query?: unknown;
  headers?: Record<string, string | string[] | undefined>;
}): boolean {
  if (!ADMIN_TOKEN) return true;
  const q = (request.query ?? {}) as Record<string, string | undefined>;
  const auth = String(request.headers?.authorization || '');
  const bearer = auth.startsWith('Bearer ') ? auth.slice(7).trim() : '';
  return q.token === ADMIN_TOKEN || bearer === ADMIN_TOKEN;
}

function parseDaysParam(raw: string | undefined): number | null {
  if (!raw) return 14;
  if (raw === 'all' || raw === '0') return null;
  const n = Number(raw);
  if (!Number.isFinite(n) || n <= 0) return 14;
  return Math.min(365, Math.floor(n));
}

app.get<{ Querystring: { days?: string; token?: string } }>(
  '/api/admin/stats',
  async (request, reply) => {
    if (!checkAdminAccess(request)) {
      return reply.status(401).send({ error: '需要管理员口令（ADMIN_TOKEN）' });
    }
    const windowDays = parseDaysParam(request.query?.days);
    return db.getAnalyticsReport(windowDays);
  },
);

app.get<{ Querystring: { days?: string; token?: string } }>(
  '/api/admin/dashboard',
  async (request, reply) => {
    if (!checkAdminAccess(request)) {
      return reply.status(401).send('Unauthorized: ADMIN_TOKEN required');
    }
    const windowDays = parseDaysParam(request.query?.days);
    const report = db.getAnalyticsReport(windowDays);
    reply.header('Content-Type', 'text/html; charset=utf-8');
    return renderAdminDashboardHtml(report, request.query?.token || '');
  },
);

app.post<{
  Body: { snapshot: BuildSnapshot; finalWins: number; finalLosses: number };
}>('/api/run/finish', async (request, reply) => {
  const { snapshot, finalWins, finalLosses } = request.body ?? {};
  if (!snapshot || typeof snapshot.nickname !== 'string') {
    return reply.status(400).send({ error: '无效战绩提交' });
  }
  const safeWins = Math.max(0, Math.min(12, Math.floor(Number(finalWins) || 0)));
  const safeLosses = Math.max(0, Math.min(6, Math.floor(Number(finalLosses) || 0)));
  const id = db.recordHallOfFame(snapshot, safeWins, safeLosses);
  return { ok: true, id };
});

app.get('/api/leaderboard', async () => {
  return {
    version: GAME_VERSION,
    stats: db.getStats(),
    entries: db.getLeaderboard(25),
  };
});

// ================= 快速迭代：服务端实机批注与文案热改 API =================

app.get('/api/dev/annotations', async () => {
  const entries = db.listAnnotations();
  return {
    entries,
    markdown: formatAnnotationsMarkdown(entries),
    canWriteSource: CAN_WRITE_SOURCE,
    annotationsMdPath: ANNOTATIONS_MD_PATH,
  };
});

app.get('/api/dev/annotations/markdown', async (_req, reply) => {
  const md = formatAnnotationsMarkdown(db.listAnnotations());
  reply.header('Content-Type', 'text/markdown; charset=utf-8');
  return md;
});

app.post<{
  Body: { screen?: string; targetLabel?: string; category?: string; note?: string };
}>('/api/dev/annotations', async (request, reply) => {
  const body = request.body ?? {};
  const screen = String(body.screen || '未分类页面').trim().slice(0, 60);
  const targetLabel = String(body.targetLabel || '页面元素').trim().slice(0, 120);
  const category = String(body.category || '视觉/美术').trim().slice(0, 30);
  const note = String(body.note || '').trim().slice(0, 1000);
  if (!note) {
    return reply.status(400).send({ error: '批注内容不能为空' });
  }
  const entry = db.createAnnotation({ screen, targetLabel, category, note });
  syncAnnotationsMarkdownFile(db);
  return { ok: true, entry };
});

app.patch<{
  Params: { id: string };
  Body: { note?: string; category?: string; resolved?: boolean };
}>('/api/dev/annotations/:id', async (request, reply) => {
  const updated = db.updateAnnotation(request.params.id, request.body ?? {});
  if (!updated) {
    return reply.status(404).send({ error: '未找到该批注' });
  }
  syncAnnotationsMarkdownFile(db);
  return { ok: true, entry: updated };
});

app.delete<{ Params: { id: string } }>('/api/dev/annotations/:id', async (request) => {
  const deleted = db.deleteAnnotation(request.params.id);
  syncAnnotationsMarkdownFile(db);
  return { ok: deleted };
});

app.delete('/api/dev/annotations', async () => {
  db.clearAnnotations();
  syncAnnotationsMarkdownFile(db);
  return { ok: true };
});

app.get('/api/dev/texts', async () => {
  const uiText =
    db.getTextOverride<Record<string, unknown>>('uiText') ??
    readJsonIfExists<Record<string, unknown>>(UI_TEXT_SOURCE_PATH);
  const gameTexts =
    db.getTextOverride<Record<string, unknown>>('gameTexts') ??
    readJsonIfExists<Record<string, unknown>>(GAME_TEXTS_SOURCE_PATH);
  return {
    canWriteSource: CAN_WRITE_SOURCE,
    uiText,
    gameTexts,
  };
});

app.post<{
  Body: {
    uiText?: Record<string, unknown>;
    gameTexts?: Record<string, unknown>;
  };
}>('/api/dev/texts', async (request) => {
  const { uiText, gameTexts } = request.body ?? {};
  const writtenFiles: string[] = [];

  if (uiText && typeof uiText === 'object') {
    db.saveTextOverride('uiText', uiText);
    if (CAN_WRITE_SOURCE) {
      const existing = readJsonIfExists<Record<string, unknown>>(UI_TEXT_SOURCE_PATH) ?? {};
      const merged = { ...existing, ...uiText };
      fs.writeFileSync(UI_TEXT_SOURCE_PATH, JSON.stringify(merged, null, 2) + '\n', 'utf8');
      writtenFiles.push('apps/web/src/data/uiText.json');
    }
  }

  if (gameTexts && typeof gameTexts === 'object') {
    db.saveTextOverride('gameTexts', gameTexts);
    applyGameTextsPatch(gameTexts as PartialGameTextsBundle);
    if (CAN_WRITE_SOURCE) {
      const existing = readJsonIfExists<Record<string, unknown>>(GAME_TEXTS_SOURCE_PATH) ?? {};
      const merged = { ...existing, ...gameTexts };
      fs.writeFileSync(GAME_TEXTS_SOURCE_PATH, JSON.stringify(merged, null, 2) + '\n', 'utf8');
      writtenFiles.push('packages/shared/src/data/gameTexts.json');
    }
  }

  return {
    ok: true,
    savedToDb: true,
    writtenFiles,
  };
});

// 生产环境单容器托管前端静态文件（静态图片/图集开启长缓存，大幅提升公网与移动端加载速度）
if (fs.existsSync(WEB_DIST_DIR)) {
  await app.register(fastifyStatic, {
    root: WEB_DIST_DIR,
    prefix: '/',
    cacheControl: false,
    setHeaders(res, filePath) {
      const normalized = filePath.replace(/\\/g, '/');
      if (normalized.endsWith('/index.html')) {
        res.setHeader('Cache-Control', 'no-cache');
      } else if (/\/assets\/index-[^/]+\.(js|css)$/.test(normalized)) {
        res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
      } else if (normalized.includes('/assets/')) {
        res.setHeader('Cache-Control', 'public, max-age=604800, stale-while-revalidate=86400');
      }
    },
  });

  app.setNotFoundHandler((req, reply) => {
    if (req.url.startsWith('/api/')) {
      return reply.status(404).send({ error: 'API route not found' });
    }
    return reply.sendFile('index.html');
  });
}

try {
  await app.listen({ port: PORT, host: HOST });
  app.log.info(`Roaming Roulette server running at http://${HOST}:${PORT}`);
} catch (err) {
  app.log.error(err);
  process.exit(1);
}
